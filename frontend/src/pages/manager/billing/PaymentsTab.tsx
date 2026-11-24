import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Flex, Form, Input, InputNumber, Modal, Space, Typography, theme } from 'antd'
import { CheckOutlined, CloseOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../../api/client'
import { useCurrentBuilding } from '../../../building/CurrentBuilding'
import ResponsiveTable from '../../../components/ResponsiveTable'
import type { Paged, PendingPayment } from '../../../types'
import { formatDateTime, formatMoney, moneyInputProps } from '../../../utils/format'

const PAGE_SIZE = 20

/** Hàng chờ: các khoản người thuê báo đã chuyển khoản, quản lý đối chiếu rồi xác nhận hoặc từ chối. */
export default function PaymentsTab() {
  const { token } = theme.useToken()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [page, setPage] = useState(1)
  const [confirming, setConfirming] = useState<PendingPayment | null>(null)
  const [rejecting, setRejecting] = useState<PendingPayment | null>(null)
  const [confirmForm] = Form.useForm<{ amount: number }>()
  const [rejectForm] = Form.useForm<{ reason: string }>()

  const { data, isLoading } = useQuery({
    queryKey: ['payments', buildingId, 'PENDING', page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<Paged<PendingPayment>>('/payments', {
          params: { buildingId, status: 'PENDING', page, pageSize: PAGE_SIZE },
        })
      ).data,
  })
  const refresh = () => {
    for (const key of ['payments', 'payments-pending-count', 'invoices', 'invoice', 'billing-board']) {
      queryClient.invalidateQueries({ queryKey: [key] })
    }
  }

  const confirm = useMutation({
    mutationFn: ({ id, amount }: { id: number; amount: number }) => api.post(`/payments/${id}/confirm`, { amount }),
    onSuccess: () => {
      message.success('Đã xác nhận thanh toán')
      setConfirming(null)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => api.post(`/payments/${id}/reject`, { reason }),
    onSuccess: () => {
      message.success('Đã từ chối khoản thanh toán')
      setRejecting(null)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const remaining = (p: PendingPayment) => p.invoice.total - p.invoice.paidAmount
  const actions = (p: PendingPayment) => (
    <Space wrap>
      <Button
        type="primary"
        icon={<CheckOutlined />}
        onClick={() => {
          confirmForm.setFieldsValue({ amount: p.amount })
          setConfirming(p)
        }}
      >
        Xác nhận
      </Button>
      <Button
        danger
        icon={<CloseOutlined />}
        onClick={() => {
          rejectForm.resetFields()
          setRejecting(p)
        }}
      >
        Từ chối
      </Button>
      <Button onClick={() => navigate(`/invoices/${p.invoiceId}`)}>Hóa đơn</Button>
    </Space>
  )

  return (
    <>
      <Typography.Paragraph type="secondary">
        Đối chiếu với sao kê ngân hàng (nội dung chuyển khoản là mã hóa đơn) rồi mới xác nhận. Bạn có thể sửa lại số
        tiền thực nhận.
      </Typography.Paragraph>
      <ResponsiveTable<PendingPayment>
        rowKey="id"
        data={data?.items}
        loading={isLoading}
        emptyText="Không có khoản nào chờ xác nhận"
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        columns={[
          { title: 'Hóa đơn', render: (_, p) => <Typography.Text strong>{p.invoice.code}</Typography.Text> },
          { title: 'Phòng', render: (_, p) => p.invoice.room.code },
          { title: 'Người báo', render: (_, p) => p.submittedBy?.fullName ?? '—' },
          { title: 'Số tiền khai', align: 'right', render: (_, p) => formatMoney(p.amount) },
          { title: 'Còn nợ', align: 'right', render: (_, p) => formatMoney(remaining(p)) },
          { title: 'Lúc báo', render: (_, p) => formatDateTime(p.createdAt) },
          { title: 'Ghi chú', render: (_, p) => p.note || '—' },
          { title: '', align: 'right', render: (_, p) => actions(p) },
        ]}
        renderCard={(p) => (
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Flex justify="space-between" align="center">
              <Typography.Text strong>
                Phòng {p.invoice.room.code} · {p.invoice.code}
              </Typography.Text>
              <Typography.Text strong style={{ color: token.colorPrimary }}>
                {formatMoney(p.amount)}
              </Typography.Text>
            </Flex>
            <Typography.Text type="secondary">
              {p.submittedBy?.fullName} · {formatDateTime(p.createdAt)} · còn nợ {formatMoney(remaining(p))}
            </Typography.Text>
            {p.note && <Typography.Text>{p.note}</Typography.Text>}
            {actions(p)}
          </Space>
        )}
      />

      <Modal
        open={Boolean(confirming)}
        title={`Xác nhận thanh toán ${confirming?.invoice.code ?? ''}`}
        okText="Xác nhận đã nhận tiền"
        cancelText="Hủy"
        onCancel={() => setConfirming(null)}
        onOk={() => confirmForm.submit()}
        confirmLoading={confirm.isPending}
        forceRender
      >
        <Typography.Paragraph>
          Người thuê báo <strong>{formatMoney(confirming?.amount)}</strong>. Nhập số tiền bạn thực sự nhận được:
        </Typography.Paragraph>
        <Form
          form={confirmForm}
          layout="vertical"
          onFinish={({ amount }) => confirming && confirm.mutate({ id: confirming.id, amount })}
        >
          <Form.Item
            name="amount"
            label="Số tiền thực nhận"
            extra={confirming && `Hóa đơn còn nợ ${formatMoney(remaining(confirming))}`}
            rules={[
              { required: true, message: 'Nhập số tiền' },
              { type: 'number', min: 1, message: 'Số tiền phải lớn hơn 0' },
              {
                type: 'number',
                max: confirming ? remaining(confirming) : undefined,
                message: 'Không được vượt số còn nợ',
              },
            ]}
          >
            <InputNumber style={{ width: '100%' }} inputMode="numeric" {...moneyInputProps} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(rejecting)}
        title={`Từ chối khoản của ${rejecting?.submittedBy?.fullName ?? ''}`}
        okText="Từ chối"
        okButtonProps={{ danger: true }}
        cancelText="Hủy"
        onCancel={() => setRejecting(null)}
        onOk={() => rejectForm.submit()}
        confirmLoading={reject.isPending}
        forceRender
      >
        <Form
          form={rejectForm}
          layout="vertical"
          onFinish={({ reason }) => rejecting && reject.mutate({ id: rejecting.id, reason })}
        >
          <Form.Item
            name="reason"
            label="Lý do (người thuê sẽ thấy)"
            rules={[{ required: true, min: 3, message: 'Nhập lý do (ít nhất 3 ký tự)' }]}
          >
            <Input.TextArea rows={2} maxLength={200} placeholder="Ví dụ: Chưa thấy tiền về tài khoản" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
