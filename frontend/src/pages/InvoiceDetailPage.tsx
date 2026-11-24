import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Empty,
  Flex,
  Form,
  Image,
  Input,
  InputNumber,
  List,
  Modal,
  Radio,
  Result,
  Skeleton,
  Space,
  Tag,
  Typography,
  theme,
} from 'antd'
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  PlusOutlined,
  PrinterOutlined,
  SendOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import { api, errorMessage } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import PageHeader from '../components/PageHeader'
import { INVOICE_STATUS, PAYMENT_METHOD, PAYMENT_STATUS, type InvoiceDetail, type InvoiceItem } from '../types'
import { formatDate, formatDateTime, formatMoney, formatPeriod, moneyInputProps } from '../utils/format'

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
      <div className="page">
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    )
  }
  if (error || !invoice) {
    return (
      <div className="page">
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
  const status = INVOICE_STATUS[invoice.status]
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

  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <Button
        type="link"
        icon={<ArrowLeftOutlined />}
        onClick={() => navigate(back)}
        style={{ paddingInline: 0 }}
        className="no-print"
      >
        Quay lại
      </Button>
      <PageHeader
        title={`Hóa đơn tháng ${formatPeriod(invoice.period)} · Phòng ${invoice.room.code}`}
        description={
          <Space wrap size={8}>
            <Tag color={status.color}>{status.label}</Tag>
            <Typography.Text type="secondary">Mã {invoice.code}</Typography.Text>
          </Space>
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
      {invoice.status === 'OVERDUE' && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Hóa đơn đã quá hạn từ ngày ${formatDate(invoice.dueDate)}`}
        />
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
                  style={{ whiteSpace: 'nowrap', color: item.amount < 0 ? token.colorSuccess : undefined }}
                >
                  {formatMoney(item.amount)}
                </Typography.Text>
              </Flex>
            </List.Item>
          )}
        />
        <Descriptions column={1} size="small" style={{ marginTop: 12 }}>
          <Descriptions.Item label={<strong>Tổng cộng</strong>}>
            <Typography.Text strong style={{ fontSize: 18 }}>
              {formatMoney(invoice.total)}
            </Typography.Text>
          </Descriptions.Item>
          {!isDraft && <Descriptions.Item label="Đã thanh toán">{formatMoney(invoice.paidAmount)}</Descriptions.Item>}
          {!isDraft && invoice.status !== 'CANCELLED' && (
            <Descriptions.Item label="Còn lại">
              <Typography.Text strong style={{ color: invoice.remaining > 0 ? token.colorError : token.colorSuccess }}>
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

      {payable && !isStaff && invoice.transfer && (
        <Card title="Thanh toán" style={{ marginBottom: 16 }} className="no-print">
          {invoice.transfer.bankAccountNo ? (
            <Flex gap={20} wrap align="center">
              {invoice.transfer.qrUrl && (
                <Image src={invoice.transfer.qrUrl} alt="Mã QR chuyển khoản" width={200} preview={false} fallback="" />
              )}
              <div style={{ flex: '1 1 220px' }}>
                <Descriptions column={1} size="small">
                  <Descriptions.Item label="Số tài khoản">
                    <Typography.Text copyable strong>
                      {invoice.transfer.bankAccountNo}
                    </Typography.Text>
                  </Descriptions.Item>
                  {invoice.transfer.bankAccountName && (
                    <Descriptions.Item label="Chủ tài khoản">{invoice.transfer.bankAccountName}</Descriptions.Item>
                  )}
                  <Descriptions.Item label="Số tiền">
                    <Typography.Text copyable={{ text: String(invoice.remaining) }} strong>
                      {formatMoney(invoice.remaining)}
                    </Typography.Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Nội dung">
                    <Typography.Text copyable strong>
                      {invoice.transfer.content}
                    </Typography.Text>
                  </Descriptions.Item>
                </Descriptions>
                <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
                  Giữ đúng nội dung chuyển khoản để quản lý đối chiếu. Chuyển xong, bấm nút bên dưới.
                </Typography.Paragraph>
              </div>
            </Flex>
          ) : (
            <Typography.Paragraph>
              Tòa chưa cài đặt tài khoản nhận tiền. Vui lòng liên hệ quản lý để biết cách thanh toán.
            </Typography.Paragraph>
          )}
          <Button
            type="primary"
            size="large"
            block
            icon={<CheckCircleOutlined />}
            onClick={() => openDialog('pay')}
            style={{ marginTop: 8 }}
          >
            Tôi đã chuyển khoản
          </Button>
        </Card>
      )}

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
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có thanh toán nào" />
        ) : (
          <List
            dataSource={invoice.payments}
            renderItem={(p) => (
              <List.Item style={{ paddingInline: 0 }}>
                <Flex justify="space-between" gap={12} style={{ width: '100%' }}>
                  <div style={{ minWidth: 0 }}>
                    <Space size={6} wrap>
                      <Typography.Text strong>{formatMoney(p.amount)}</Typography.Text>
                      <Tag color={PAYMENT_STATUS[p.status].color}>{PAYMENT_STATUS[p.status].label}</Tag>
                      <Typography.Text type="secondary">{PAYMENT_METHOD[p.method] ?? p.method}</Typography.Text>
                    </Space>
                    <div>
                      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                        {formatDateTime(p.createdAt)}
                        {p.submittedBy ? ` · ${p.submittedBy.fullName}` : ''}
                        {p.note ? ` · ${p.note}` : ''}
                      </Typography.Text>
                    </div>
                  </div>
                </Flex>
              </List.Item>
            )}
          />
        )}
      </Card>

      <Modal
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
        okButtonProps={{ danger: dialog === 'cancel' }}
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
                <InputNumber style={{ width: '100%' }} inputMode="numeric" {...moneyInputProps} />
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
                <InputNumber style={{ width: '100%' }} inputMode="numeric" {...signedMoneyProps} />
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
      </Modal>
    </div>
  )
}
