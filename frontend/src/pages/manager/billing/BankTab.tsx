import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Flex, Modal, Popconfirm, Segmented, Select, Space, Tag, Typography } from 'antd'
import { api, errorMessage } from '../../../api/client'
import { useCurrentBuilding } from '../../../building/CurrentBuilding'
import ResponsiveTable from '../../../components/ResponsiveTable'
import {
  BANK_TXN_STATUS,
  type BankTransactionRow,
  type BankTxnStatus,
  type InvoiceList,
  type Paged,
} from '../../../types'
import { formatDateTime, formatMoney } from '../../../utils/format'

const PAGE_SIZE = 20
const PAYABLE = ['UNPAID', 'PARTIAL', 'OVERDUE']

/** Giao dịch tiền vào tài khoản của tòa do ngân hàng báo về. Chưa khớp thì quản lý gán vào hóa đơn hoặc bỏ qua. */
export default function BankTab() {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [status, setStatus] = useState<BankTxnStatus>('UNMATCHED')
  const [page, setPage] = useState(1)
  const [assigning, setAssigning] = useState<BankTransactionRow | null>(null)
  const [invoiceId, setInvoiceId] = useState<number | null>(null)
  const [search, setSearch] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['bank-txns', buildingId, status, page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<Paged<BankTransactionRow>>('/bank/transactions', {
          params: { buildingId, status, page, pageSize: PAGE_SIZE },
        })
      ).data,
  })

  // Chỉ lấy hóa đơn còn nợ: truy vấn riêng từng trạng thái rồi gộp (lọc ở trình duyệt sẽ bỏ sót khi có nhiều hóa đơn)
  const candidates = useQuery({
    queryKey: ['bank-invoice-search', buildingId, search],
    enabled: Boolean(buildingId && assigning),
    queryFn: async () => {
      const pages = await Promise.all(
        PAYABLE.map((status) =>
          api.get<InvoiceList>('/invoices', { params: { buildingId, status, q: search || undefined, pageSize: 30 } }),
        ),
      )
      return pages.flatMap((p) => p.data.items)
    },
  })

  const refresh = () => {
    for (const key of ['bank-txns', 'bank-unmatched-count', 'invoices', 'invoice', 'billing-board', 'dashboard']) {
      queryClient.invalidateQueries({ queryKey: [key] })
    }
  }

  const assign = useMutation({
    mutationFn: ({ id, invoiceId }: { id: number; invoiceId: number }) =>
      api.post(`/bank/transactions/${id}/assign`, { invoiceId }),
    onSuccess: () => {
      message.success('Đã ghi nhận thanh toán cho hóa đơn')
      setAssigning(null)
      setInvoiceId(null)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const dismiss = useMutation({
    mutationFn: (id: number) => api.post(`/bank/transactions/${id}/dismiss`),
    onSuccess: () => {
      message.success('Đã đánh dấu xử lý')
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const actions = (t: BankTransactionRow) =>
    t.status === 'UNMATCHED' ? (
      <Space wrap>
        <Button
          type="primary"
          disabled={t.wrongAccount}
          title={t.wrongAccount ? 'Tiền không vào đúng tài khoản đã khai của tòa nên không gán được' : undefined}
          onClick={() => {
            setInvoiceId(null)
            setSearch('')
            setAssigning(t)
          }}
        >
          Gán hóa đơn
        </Button>
        <Popconfirm
          title="Đánh dấu đã xử lý ngoài hệ thống?"
          description="Dùng khi khoản này không phải tiền hóa đơn hoặc bạn đã hoàn lại."
          okText="Đã xử lý"
          cancelText="Không"
          onConfirm={() => dismiss.mutate(t.id)}
        >
          <Button>Bỏ qua</Button>
        </Popconfirm>
      </Space>
    ) : t.invoice ? (
      <Typography.Text type="secondary">
        {t.invoice.code} · phòng {t.invoice.room.code}
      </Typography.Text>
    ) : null

  return (
    <>
      <Typography.Paragraph type="secondary">
        Khi ngân hàng báo có tiền vào, hệ thống tự ghi nhận nếu nội dung chuyển khoản có mã hóa đơn và số tiền không
        vượt số còn nợ. Các khoản còn lại hiện ở đây để bạn xử lý.
      </Typography.Paragraph>
      <Segmented
        value={status}
        onChange={(v) => {
          setStatus(v as BankTxnStatus)
          setPage(1)
        }}
        options={(Object.keys(BANK_TXN_STATUS) as BankTxnStatus[]).map((s) => ({
          value: s,
          label: BANK_TXN_STATUS[s].label,
        }))}
        style={{ marginBottom: 12 }}
      />
      <ResponsiveTable<BankTransactionRow>
        rowKey="id"
        data={data?.items}
        loading={isLoading}
        emptyText={status === 'UNMATCHED' ? 'Không có giao dịch nào chờ xử lý' : 'Chưa có giao dịch'}
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        columns={[
          { title: 'Thời gian', render: (_, t) => formatDateTime(t.occurredAt) },
          {
            title: 'Số tiền',
            align: 'right',
            render: (_, t) => <Typography.Text strong>{formatMoney(t.amount)}</Typography.Text>,
          },
          { title: 'Nội dung', render: (_, t) => t.content || '—' },
          {
            title: 'Trạng thái',
            render: (_, t) => (
              <Space direction="vertical" size={0}>
                <Tag color={BANK_TXN_STATUS[t.status].color}>{BANK_TXN_STATUS[t.status].label}</Tag>
                {t.reason && (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t.reason}
                  </Typography.Text>
                )}
              </Space>
            ),
          },
          { title: '', align: 'right', render: (_, t) => actions(t) },
        ]}
        renderCard={(t) => (
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Flex justify="space-between" align="center">
              <Typography.Text strong>{formatMoney(t.amount)}</Typography.Text>
              <Tag color={BANK_TXN_STATUS[t.status].color} style={{ margin: 0 }}>
                {BANK_TXN_STATUS[t.status].label}
              </Tag>
            </Flex>
            <Typography.Text type="secondary">{formatDateTime(t.occurredAt)}</Typography.Text>
            <Typography.Text style={{ overflowWrap: 'anywhere' }}>{t.content || '—'}</Typography.Text>
            {t.reason && (
              <Typography.Text type="warning" style={{ fontSize: 13 }}>
                {t.reason}
              </Typography.Text>
            )}
            {actions(t)}
          </Space>
        )}
      />

      <Modal
        open={Boolean(assigning)}
        title={`Gán khoản ${formatMoney(assigning?.amount)} vào hóa đơn`}
        okText="Ghi nhận thanh toán"
        cancelText="Hủy"
        okButtonProps={{ disabled: !invoiceId }}
        confirmLoading={assign.isPending}
        onCancel={() => setAssigning(null)}
        onOk={() => assigning && invoiceId && assign.mutate({ id: assigning.id, invoiceId })}
      >
        <Typography.Paragraph type="secondary" style={{ overflowWrap: 'anywhere' }}>
          Nội dung chuyển khoản: {assigning?.content || '—'}
        </Typography.Paragraph>
        <Select
          showSearch
          filterOption={false}
          style={{ width: '100%' }}
          size="large"
          placeholder="Gõ mã phòng hoặc mã hóa đơn"
          value={invoiceId}
          onSearch={setSearch}
          onChange={setInvoiceId}
          loading={candidates.isFetching}
          notFoundContent="Không có hóa đơn còn nợ phù hợp"
          options={(candidates.data ?? []).map((i) => ({
            value: i.id,
            label: `${i.code} · phòng ${i.room.code} · còn nợ ${formatMoney(i.total - i.paidAmount)}`,
          }))}
        />
        <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0' }}>
          Số tiền không được vượt số còn nợ của hóa đơn; nếu cần, hãy ghi nhận thủ công ở tab Hóa đơn.
        </Typography.Paragraph>
      </Modal>
    </>
  )
}
