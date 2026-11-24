import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Flex,
  Form,
  Image,
  Input,
  InputNumber,
  List,
  Progress,
  Radio,
  Result,
  Skeleton,
  Space,
  Typography,
  theme,
} from 'antd'
import {
  CheckCircleOutlined,
  DeleteOutlined,
  HistoryOutlined,
  PlusOutlined,
  PrinterOutlined,
  SendOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { api, errorMessage } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { CopyButton, EmptyState, MoneyInput, PageHeader, ResponsiveModal, StatusBadge } from '../components/ui'
import { PAYMENT_METHOD, type InvoiceDetail, type InvoiceItem } from '../types'
import { formatDate, formatDateTime, formatMoney, formatPeriod } from '../utils/format'

type Dialog = 'pay' | 'adjust' | 'cancel' | null

/** Chấp nhận số âm cho dòng điều chỉnh (moneyInputProps bỏ dấu trừ) */
const signedMoneyProps = {
  formatter: (v?: string | number) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
  parser: (v?: string) => Number((v ?? '').replace(/[^\d-]/g, '')) as unknown as number,
}

/** Hóa đơn: người thuê xem và báo đã chuyển khoản; quản lý xem, phát hành, điều chỉnh, ghi nhận, hủy. */
export default function InvoiceDetailPage() {
  const { token } = theme.useToken()
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { message, modal } = App.useApp()
  const { profile } = useAuth()
  const isStaff = profile?.user.role !== 'TENANT'
  const [dialog, setDialog] = useState<Dialog>(null)
  const [form] = Form.useForm()

  const key = ['invoice', id]
  const {
    data: invoice,
    isLoading,
    error,
  } = useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<InvoiceDetail>(`/invoices/${id}`)).data,
  })

  const refresh = () => {
    for (const k of ['invoice', 'invoices', 'billing-board', 'payments', 'payments-pending-count', 'my-invoices']) {
      queryClient.invalidateQueries({ queryKey: [k] })
    }
  }

  /** Mọi thao tác: gọi API, báo kết quả, làm mới dữ liệu, đóng hộp thoại. */
  const run = useMutation({
    mutationFn: async ({ call }: { call: () => Promise<unknown>; success: string }) => call(),
    onSuccess: (_, { success }) => {
      message.success(success)
      setDialog(null)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  if (isLoading) {
    return (
      <div className="page page--narrow">
        <Skeleton active title={{ width: '60%' }} paragraph={{ rows: 2 }} />
        <Card style={{ marginTop: 16 }}>
          <Skeleton active paragraph={{ rows: 4 }} />
        </Card>
      </div>
    )
  }
  if (error || !invoice) {
    return (
      <div className="page page--narrow">
        <Result
          status="404"
          title="Không mở được hóa đơn"
          subTitle={errorMessage(error, 'Hóa đơn không tồn tại hoặc bạn không có quyền xem')}
          extra={<Button onClick={() => navigate(isStaff ? '/billing' : '/invoices')}>Quay lại</Button>}
        />
      </div>
    )
  }

  const base = `/invoices/${id}`
  const payable = ['UNPAID', 'PARTIAL', 'OVERDUE'].includes(invoice.status)
  const isDraft = invoice.status === 'DRAFT'
  const hasPending = invoice.payments.some((p) => p.status === 'PENDING')
  const back = isStaff
    ? `/billing?tab=invoices&period=${new Date(invoice.period).toISOString().slice(0, 7)}`
    : '/invoices'

  function openDialog(next: Exclude<Dialog, null>) {
    form.resetFields()
    if (next === 'pay') form.setFieldsValue({ amount: invoice!.remaining, method: isStaff ? 'CASH' : 'BANK_TRANSFER' })
    setDialog(next)
  }

  function submit(values: Record<string, unknown>) {
    if (dialog === 'pay') {
      const v = values as { amount: number; method: string; note?: string }
      run.mutate({
        success: isStaff ? 'Đã ghi nhận thanh toán' : 'Đã gửi báo chuyển khoản. Quản lý sẽ xác nhận sau khi đối chiếu.',
        call: () =>
          api.post(`${base}/payments`, {
            amount: v.amount,
            method: isStaff ? v.method : undefined,
            note: v.note?.trim() || undefined,
          }),
      })
    }
    if (dialog === 'adjust') {
      const v = values as { label: string; amount: number }
      run.mutate({
        success: 'Đã thêm dòng điều chỉnh',
        call: () => api.post(`${base}/adjustments`, { label: v.label.trim(), amount: v.amount }),
      })
    }
    if (dialog === 'cancel') {
      const v = values as { reason: string }
      run.mutate({
        success: 'Đã hủy hóa đơn',
        call: async () => {
          await api.post(`${base}/cancel`, { reason: v.reason.trim() })
          navigate(back, { replace: true })
        },
      })
    }
  }

  const confirmThen = (title: string, content: string, success: string, call: () => Promise<unknown>, danger = false) =>
    modal.confirm({
      title,
      content,
      okText: 'Đồng ý',
      okButtonProps: { danger },
      cancelText: 'Hủy',
      onOk: () => run.mutateAsync({ call, success }).catch(() => undefined),
    })

  const itemDescription = (i: InvoiceItem) => {
    if (i.code === 'ADJUSTMENT') return null
    if (i.code === 'RENT') return 'Theo hợp đồng'
    return [i.detail, `${i.quantity} × ${formatMoney(i.unitPrice)}`].filter(Boolean).join(' · ')
  }

  // Hạn thanh toán: ≤ 3 ngày màu cảnh báo, quá hạn màu lỗi
  const percentPaid = invoice.total > 0 ? Math.round((invoice.paidAmount / invoice.total) * 100) : 0
  const dueDays = dayjs(invoice.dueDate).startOf('day').diff(dayjs().startOf('day'), 'day')
  const dueColor = dueDays < 0 ? token.colorError : dueDays <= 3 ? token.colorWarning : token.colorTextSecondary
  const dueTail = dueDays < 0 ? ` · quá hạn ${-dueDays} ngày` : dueDays === 0 ? ' · hôm nay' : ` · còn ${dueDays} ngày`

  return (
    <div className="page page--narrow">
      <PageHeader
        back={{ to: back, label: isStaff ? 'Chốt số & hóa đơn' : 'Hóa đơn' }}
        title={`Hóa đơn tháng ${formatPeriod(invoice.period)} · Phòng ${invoice.room.code}`}
        description={
          <Flex wrap align="center" gap={8}>
            <StatusBadge kind="invoice" status={invoice.status} size="md" />
            <Typography.Text type="secondary">Mã {invoice.code}</Typography.Text>
            <CopyButton text={invoice.code} label="Sao chép mã hóa đơn" />
          </Flex>
        }
        extra={
          <Button icon={<PrinterOutlined />} onClick={() => window.print()} className="no-print">
            In hóa đơn
          </Button>
        }
      />

      {invoice.status === 'CANCELLED' && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Hóa đơn đã hủy"
          description={invoice.cancelReason}
        />
      )}

      {/* Tóm tắt: số còn phải trả nổi bật nhất trang (ui-spec 4.4) */}
      {!isDraft && invoice.status !== 'CANCELLED' && (
        <Card style={{ marginBottom: 16 }}>
          {payable ? (
            <>
              <Typography.Text type="secondary">Còn phải trả</Typography.Text>
              <div className="ui-money-lg">{formatMoney(invoice.remaining)}</div>
              {invoice.paidAmount > 0 && (
                <>
                  <Progress
                    percent={percentPaid}
                    showInfo={false}
                    strokeColor={token.colorSuccess}
                    aria-label={`Đã trả ${percentPaid}%`}
                    style={{ margin: '8px 0 0' }}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Đã trả {formatMoney(invoice.paidAmount)} / {formatMoney(invoice.total)}
                  </Typography.Text>
                </>
              )}
              <div style={{ marginTop: 4, color: dueColor }}>
                Hạn {formatDate(invoice.dueDate)}
                {dueTail}
              </div>
            </>
          ) : (
            <Flex align="center" gap={8} style={{ color: token.colorSuccess }}>
              <CheckCircleOutlined aria-hidden />
              <Typography.Text strong style={{ color: 'inherit' }}>
                Đã thanh toán đủ {formatMoney(invoice.total)}
              </Typography.Text>
            </Flex>
          )}

          {/* Người thuê: thông tin chuyển khoản ngay dưới số tiền */}
          {payable && !isStaff && invoice.transfer && (
            <div className="no-print" style={{ marginTop: 16 }}>
              {invoice.transfer.bankAccountNo ? (
                <Flex gap={20} wrap align="flex-start">
                  {invoice.transfer.qrUrl && (
                    <div className="ui-qr">
                      <Image
                        src={invoice.transfer.qrUrl}
                        alt={`Mã QR chuyển khoản ${formatMoney(invoice.remaining)} cho hóa đơn ${invoice.code}`}
                        width={220}
                        preview={false}
                        fallback=""
                      />
                    </div>
                  )}
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <Descriptions column={1} size="small">
                      <Descriptions.Item label="Số tài khoản">
                        <Typography.Text copyable strong className="ui-num">
                          {invoice.transfer.bankAccountNo}
                        </Typography.Text>
                      </Descriptions.Item>
                      {invoice.transfer.bankAccountName && (
                        <Descriptions.Item label="Chủ tài khoản">{invoice.transfer.bankAccountName}</Descriptions.Item>
                      )}
                      <Descriptions.Item label="Số tiền">
                        <Typography.Text copyable={{ text: String(invoice.remaining) }} strong className="ui-num">
                          {formatMoney(invoice.remaining)}
                        </Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="Nội dung">
                        <Typography.Text copyable strong>
                          {invoice.transfer.content}
                        </Typography.Text>
                      </Descriptions.Item>
                    </Descriptions>
                    <Typography.Paragraph style={{ fontSize: 13, color: token.colorWarningText, marginBottom: 0 }}>
                      Giữ đúng nội dung chuyển khoản để quản lý đối chiếu. Chuyển xong, bấm nút bên dưới.
                    </Typography.Paragraph>
                  </div>
                </Flex>
              ) : (
                <Alert
                  type="info"
                  showIcon
                  message="Tòa chưa cài tài khoản nhận tiền"
                  description="Bạn liên hệ quản lý để biết cách thanh toán."
                />
              )}
              <Button
                type="primary"
                size="large"
                block
                icon={<CheckCircleOutlined />}
                onClick={() => openDialog('pay')}
                style={{ marginTop: 16 }}
              >
                Tôi đã chuyển khoản
              </Button>
            </div>
          )}
        </Card>
      )}

      {isStaff && (isDraft || payable) && (
        <Card size="small" style={{ marginBottom: 16 }} className="no-print">
          <Space wrap>
            {isDraft && (
              <>
                <Button
                  icon={<SyncOutlined />}
                  onClick={() =>
                    confirmThen(
                      'Tính lại hóa đơn nháp?',
                      'Số liệu được lấy lại từ chỉ số, người ở, xe và bảng giá hiện tại. Dòng điều chỉnh được giữ nguyên.',
                      'Đã tính lại',
                      () => api.post(`${base}/recalculate`),
                    )
                  }
                >
                  Tính lại
                </Button>
                <Button icon={<PlusOutlined />} onClick={() => openDialog('adjust')}>
                  Thêm điều chỉnh
                </Button>
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() =>
                    confirmThen(
                      'Xóa hóa đơn nháp?',
                      'Chỉ số điện nước đã nhập vẫn được giữ, bạn có thể tạo lại hóa đơn.',
                      'Đã xóa hóa đơn nháp',
                      async () => {
                        await api.delete(base)
                        navigate(back, { replace: true })
                      },
                      true,
                    )
                  }
                >
                  Xóa nháp
                </Button>
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  onClick={() =>
                    confirmThen(
                      `Phát hành hóa đơn ${formatMoney(invoice.total)}?`,
                      'Người đại diện sẽ nhận hóa đơn. Sau khi phát hành không sửa số liệu được nữa. Nếu số liệu vừa thay đổi, hóa đơn sẽ được cập nhật để bạn xem lại.',
                      'Đã phát hành hóa đơn',
                      () => api.post(`${base}/issue`, { expectedTotal: invoice.total }),
                    )
                  }
                >
                  Phát hành
                </Button>
              </>
            )}
            {payable && (
              <>
                <Button type="primary" icon={<CheckCircleOutlined />} onClick={() => openDialog('pay')}>
                  Ghi nhận thanh toán
                </Button>
                <Button
                  danger
                  onClick={() => openDialog('cancel')}
                  disabled={invoice.payments.some((p) => p.status !== 'REJECTED')}
                >
                  Hủy hóa đơn
                </Button>
              </>
            )}
          </Space>
          {payable && invoice.payments.some((p) => p.status !== 'REJECTED') && (
            <Typography.Paragraph type="secondary" style={{ margin: '8px 0 0' }}>
              Hóa đơn đã có thanh toán nên không hủy được.
            </Typography.Paragraph>
          )}
        </Card>
      )}

      <Card title="Chi tiết" style={{ marginBottom: 16 }}>
        <List
          dataSource={invoice.items}
          renderItem={(item) => (
            <List.Item
              style={{ paddingInline: 0 }}
              actions={
                isStaff && isDraft && item.code === 'ADJUSTMENT'
                  ? [
                      <Button
                        key="del"
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        aria-label={`Xóa dòng ${item.label}`}
                        className="no-print"
                        onClick={() =>
                          run.mutate({
                            success: 'Đã xóa dòng điều chỉnh',
                            call: () => api.delete(`${base}/adjustments/${item.id}`),
                          })
                        }
                      />,
                    ]
                  : []
              }
            >
              <Flex justify="space-between" gap={12} style={{ width: '100%' }}>
                <div style={{ minWidth: 0 }}>
                  <Typography.Text>{item.label}</Typography.Text>
                  {itemDescription(item) && (
                    <div>
                      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                        {itemDescription(item)}
                      </Typography.Text>
                    </div>
                  )}
                </div>
                <Typography.Text
                  strong
                  className="ui-num"
                  style={{ whiteSpace: 'nowrap', color: item.amount < 0 ? token.colorSuccess : undefined }}
                >
                  {formatMoney(item.amount)}
                </Typography.Text>
              </Flex>
            </List.Item>
          )}
        />
        <Flex
          justify="space-between"
          align="baseline"
          style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 12 }}
        >
          <Typography.Text strong>Tổng cộng</Typography.Text>
          <Typography.Text strong className="ui-num" style={{ fontSize: 18 }}>
            {formatMoney(invoice.total)}
          </Typography.Text>
        </Flex>
        <Descriptions column={1} size="small" style={{ marginTop: 12 }}>
          {!isDraft && (
            <Descriptions.Item label="Đã thanh toán">
              <span className="ui-num">{formatMoney(invoice.paidAmount)}</span>
            </Descriptions.Item>
          )}
          {!isDraft && invoice.status !== 'CANCELLED' && (
            <Descriptions.Item label="Còn lại">
              <Typography.Text
                strong
                className="ui-num"
                style={{ color: invoice.remaining > 0 ? token.colorError : token.colorSuccess }}
              >
                {formatMoney(invoice.remaining)}
              </Typography.Text>
            </Descriptions.Item>
          )}
          <Descriptions.Item label="Người nhận">{invoice.recipient.fullName}</Descriptions.Item>
          <Descriptions.Item label="Hạn thanh toán">{formatDate(invoice.dueDate)}</Descriptions.Item>
          {invoice.issuedAt && (
            <Descriptions.Item label="Phát hành">{formatDateTime(invoice.issuedAt)}</Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <Card
        title="Lịch sử thanh toán"
        extra={
          isStaff &&
          hasPending && (
            <Button size="small" type="primary" className="no-print" onClick={() => navigate('/billing?tab=payments')}>
              Xử lý khoản chờ xác nhận
            </Button>
          )
        }
      >
        {invoice.payments.length === 0 ? (
          <EmptyState compact icon={<HistoryOutlined />} title="Chưa có thanh toán nào" />
        ) : (
          <List
            dataSource={invoice.payments}
            renderItem={(p) => (
              <List.Item style={{ paddingInline: 0 }}>
                <div style={{ minWidth: 0, width: '100%' }}>
                  <Flex wrap align="center" gap={8}>
                    <Typography.Text strong className="ui-num">
                      {formatMoney(p.amount)}
                    </Typography.Text>
                    <StatusBadge kind="payment" status={p.status} />
                    <Typography.Text type="secondary">{PAYMENT_METHOD[p.method] ?? p.method}</Typography.Text>
                  </Flex>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {formatDateTime(p.createdAt)}
                    {p.submittedBy ? ` · ${p.submittedBy.fullName}` : ''}
                    {p.note ? ` · ${p.note}` : ''}
                  </Typography.Text>
                </div>
              </List.Item>
            )}
          />
        )}
      </Card>

      <ResponsiveModal
        open={dialog !== null}
        title={
          {
            pay: isStaff ? 'Ghi nhận thanh toán' : 'Báo đã chuyển khoản',
            adjust: 'Thêm dòng điều chỉnh',
            cancel: 'Hủy hóa đơn',
            '': '',
          }[dialog ?? '']
        }
        okText={dialog === 'cancel' ? 'Hủy hóa đơn' : dialog === 'pay' && !isStaff ? 'Gửi báo' : 'Lưu'}
        okDanger={dialog === 'cancel'}
        cancelText="Đóng"
        onOk={() => form.submit()}
        onCancel={() => setDialog(null)}
        confirmLoading={run.isPending}
        forceRender
      >
        <Form form={form} layout="vertical" requiredMark={false} onFinish={submit}>
          {dialog === 'pay' && (
            <>
              {!isStaff && (
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="Quản lý sẽ đối chiếu với sao kê ngân hàng rồi xác nhận. Bạn sẽ nhận thông báo khi được xác nhận."
                />
              )}
              <Form.Item
                label="Số tiền đã chuyển"
                name="amount"
                extra={`Còn nợ ${formatMoney(invoice.remaining)}. Có thể trả một phần.`}
                rules={[
                  { required: true, message: 'Nhập số tiền' },
                  { type: 'number', min: 1, message: 'Số tiền phải lớn hơn 0' },
                  { type: 'number', max: invoice.remaining, message: 'Không được vượt số còn nợ' },
                ]}
              >
                <MoneyInput />
              </Form.Item>
              {isStaff && (
                <Form.Item label="Hình thức" name="method">
                  <Radio.Group
                    options={[
                      { value: 'CASH', label: 'Tiền mặt' },
                      { value: 'BANK_TRANSFER', label: 'Chuyển khoản' },
                    ]}
                  />
                </Form.Item>
              )}
              <Form.Item label="Ghi chú" name="note" style={{ marginBottom: 0 }}>
                <Input maxLength={200} placeholder={isStaff ? 'Không bắt buộc' : 'Ví dụ: chuyển lúc 9h sáng'} />
              </Form.Item>
            </>
          )}
          {dialog === 'adjust' && (
            <>
              <Form.Item label="Nội dung" name="label" rules={[{ required: true, min: 2, message: 'Nhập nội dung' }]}>
                <Input maxLength={100} placeholder="Ví dụ: Ở nửa tháng" />
              </Form.Item>
              <Form.Item
                label="Số tiền (số âm để giảm)"
                name="amount"
                extra="Ví dụ −1.200.000 để giảm tiền phòng cho tháng ở nửa chừng"
                rules={[
                  { required: true, message: 'Nhập số tiền' },
                  {
                    type: 'number',
                    transform: (v) => Number(v),
                    validator: (_, v) =>
                      v === 0 ? Promise.reject(new Error('Số tiền phải khác 0')) : Promise.resolve(),
                  },
                ]}
                style={{ marginBottom: 0 }}
              >
                <InputNumber style={{ width: '100%' }} inputMode="numeric" suffix="đ" {...signedMoneyProps} />
              </Form.Item>
            </>
          )}
          {dialog === 'cancel' && (
            <>
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                message="Người đại diện sẽ được báo hóa đơn đã hủy. Sau đó bạn sửa chỉ số và tạo lại hóa đơn."
              />
              <Form.Item
                label="Lý do hủy"
                name="reason"
                rules={[{ required: true, min: 3, message: 'Nhập lý do (ít nhất 3 ký tự)' }]}
                style={{ marginBottom: 0 }}
              >
                <Input.TextArea rows={2} maxLength={200} />
              </Form.Item>
            </>
          )}
        </Form>
      </ResponsiveModal>
    </div>
  )
}
