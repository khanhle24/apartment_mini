import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Col, Row, Space, Typography } from 'antd'
import { FileDoneOutlined, FileAddOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../../api/client'
import { useCurrentBuilding } from '../../../building/CurrentBuilding'
import { ResponsiveTable, StatCard, StatusBadge, ToneBadge } from '../../../components/ui'
import type { BadgeVariant, Tone } from '../../../theme'
import { type Board, type BoardRow } from '../../../types'
import { formatMoney } from '../../../utils/format'
import ReadingModal from './ReadingModal'

/** Trạng thái chốt số của một phòng (chưa có hóa đơn phát hành) */
const STATE_TAG: Record<'NO_READING' | 'READY' | 'DRAFT', { label: string; tone: Tone; variant: BadgeVariant }> = {
  NO_READING: { label: 'Chưa chốt số', tone: 'warning', variant: 'soft' },
  READY: { label: 'Đã chốt số', tone: 'primary', variant: 'soft' },
  DRAFT: { label: 'Hóa đơn nháp', tone: 'neutral', variant: 'dashed' },
}

const meterText = (r: BoardRow, kind: 'electric' | 'water') => {
  if (!r.reading) return '—'
  const [a, b, used] =
    kind === 'electric'
      ? [r.reading.electricOld, r.reading.electricNew, r.reading.electricUsed]
      : [r.reading.waterOld, r.reading.waterNew, r.reading.waterUsed]
  return `${a} → ${b} (${used})`
}

/** Bảng chốt số của một tháng: nhập chỉ số từng phòng, tạo hóa đơn nháp, phát hành. */
export default function BoardTab({ period }: { period: string }) {
  const { message, modal } = App.useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [editing, setEditing] = useState<BoardRow | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['billing-board', buildingId, period],
    enabled: Boolean(buildingId),
    queryFn: async () => (await api.get<Board>('/billing/board', { params: { buildingId, period } })).data,
  })
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['billing-board', buildingId] })
    queryClient.invalidateQueries({ queryKey: ['invoices'] })
  }

  const generate = useMutation({
    mutationFn: async () =>
      (
        await api.post<{
          created: number
          existing: number
          noReading: string[]
          failed: { room: string; message: string }[]
        }>('/billing/generate', {
          buildingId,
          period,
        })
      ).data,
    onSuccess: (r) => {
      refresh()
      if (r.created) message.success(`Đã tạo ${r.created} hóa đơn nháp. Xem lại rồi phát hành.`)
      else message.info('Không có phòng nào mới để tạo hóa đơn.')
      if (r.noReading.length) message.warning(`Chưa chốt số: ${r.noReading.join(', ')}`, 6)
      for (const f of r.failed) message.error(`Phòng ${f.room}: ${f.message}`, 8)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const issueAll = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ issued: number; changed: string[]; failed: { code: string; message: string }[] }>(
          '/billing/issue-all',
          { buildingId, period },
        )
      ).data,
    onSuccess: (r) => {
      refresh()
      message.success(`Đã phát hành ${r.issued} hóa đơn`)
      if (r.changed.length) {
        modal.warning({
          title: 'Một số hóa đơn vừa thay đổi',
          content: `Số liệu của ${r.changed.join(', ')} đã thay đổi so với bản bạn xem (ví dụ có thêm người ở). Chúng chưa được phát hành, hãy xem lại rồi phát hành.`,
        })
      }
      if (r.failed.length)
        message.error(`Không phát hành được: ${r.failed.map((f) => `${f.code} (${f.message})`).join('; ')}`, 8)
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const rows = data?.rows
  const s = data?.summary
  const nextRow = (current: BoardRow | null) => {
    if (!rows || !current) return null
    const index = rows.findIndex((r) => r.contractId === current.contractId)
    return rows.slice(index + 1).find((r) => r.state === 'NO_READING' && r.editable) ?? null
  }

  const stateTag = (r: BoardRow) =>
    r.state === 'ISSUED' && r.invoice ? (
      <StatusBadge kind="invoice" status={r.invoice.status} />
    ) : (
      <ToneBadge
        tone={STATE_TAG[r.state as keyof typeof STATE_TAG].tone}
        variant={STATE_TAG[r.state as keyof typeof STATE_TAG].variant}
      >
        {STATE_TAG[r.state as keyof typeof STATE_TAG].label}
      </ToneBadge>
    )

  const actions = (r: BoardRow) => (
    <Space wrap>
      {r.editable && (
        <Button type={r.state === 'NO_READING' ? 'primary' : 'default'} onClick={() => setEditing(r)}>
          {r.reading ? 'Sửa số' : 'Chốt số'}
        </Button>
      )}
      {r.invoice && <Button onClick={() => navigate(`/invoices/${r.invoice!.id}`)}>Xem hóa đơn</Button>}
    </Space>
  )

  const roomCell = (r: BoardRow) => (
    <Space size={6} wrap>
      <Typography.Text strong>{r.room.code}</Typography.Text>
      {r.contractStatus === 'ENDED' && (
        <ToneBadge tone="neutral" variant="outline">
          Đã kết thúc
        </ToneBadge>
      )}
    </Space>
  )

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {data?.pricesError && (
        <Alert
          type="warning"
          showIcon
          message="Chưa đủ bảng giá cho kỳ này"
          description={data.pricesError}
          action={
            <Button size="small" onClick={() => navigate('/prices')}>
              Mở Bảng giá
            </Button>
          }
        />
      )}

      <Row gutter={[12, 12]}>
        {(
          [
            ['Phòng cần chốt', s?.total],
            ['Chưa chốt số', s?.noReading],
            ['Đã chốt, chờ tạo hóa đơn', s?.ready],
            ['Hóa đơn nháp', s?.draft],
            ['Đã phát hành', s?.issued],
          ] as const
        ).map(([label, value]) => (
          <Col key={label} xs={12} md={8} lg={4} style={{ minWidth: 150 }}>
            <StatCard label={label} tooltip={label} value={isLoading ? '…' : (value ?? 0)} />
          </Col>
        ))}
      </Row>

      <Space wrap>
        <Button
          type="primary"
          icon={<FileAddOutlined />}
          loading={generate.isPending}
          disabled={!s?.ready || Boolean(data?.pricesError)}
          onClick={() => generate.mutate()}
        >
          Tạo hóa đơn nháp ({s?.ready ?? 0})
        </Button>
        <Button
          icon={<FileDoneOutlined />}
          loading={issueAll.isPending}
          disabled={!s?.draft}
          onClick={() =>
            modal.confirm({
              title: `Phát hành ${s?.draft} hóa đơn nháp?`,
              content:
                'Sau khi phát hành, người đại diện từng phòng sẽ nhận được hóa đơn và không sửa số liệu được nữa.',
              okText: 'Phát hành',
              cancelText: 'Hủy',
              onOk: () => issueAll.mutateAsync().catch(() => undefined),
            })
          }
        >
          Phát hành tất cả nháp ({s?.draft ?? 0})
        </Button>
      </Space>

      <ResponsiveTable<BoardRow>
        rowKey="contractId"
        data={rows}
        loading={isLoading}
        emptyText="Không có phòng nào có người ở trong tháng này"
        columns={[
          { title: 'Phòng', render: (_, r) => roomCell(r) },
          { title: 'Đại diện', render: (_, r) => `${r.representative.fullName} · ${r.people} người` },
          { title: 'Điện (cũ → mới, dùng)', render: (_, r) => meterText(r, 'electric') },
          { title: 'Nước (cũ → mới, dùng)', render: (_, r) => meterText(r, 'water') },
          { title: 'Trạng thái', render: (_, r) => stateTag(r) },
          { title: 'Hóa đơn', align: 'right', render: (_, r) => (r.invoice ? formatMoney(r.invoice.total) : '—') },
          { title: '', align: 'right', render: (_, r) => actions(r) },
        ]}
        renderCard={(r) => (
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Space style={{ justifyContent: 'space-between', width: '100%' }}>
              <span style={{ fontSize: 17 }}>{roomCell(r)}</span>
              {stateTag(r)}
            </Space>
            <Typography.Text type="secondary">
              {r.representative.fullName} · {r.people} người
            </Typography.Text>
            {r.reading && (
              <Typography.Text>
                Điện {meterText(r, 'electric')} · Nước {meterText(r, 'water')}
              </Typography.Text>
            )}
            {r.invoice && <Typography.Text strong>{formatMoney(r.invoice.total)}</Typography.Text>}
            {actions(r)}
          </Space>
        )}
      />

      <ReadingModal
        row={editing}
        period={period}
        hasNext={Boolean(nextRow(editing))}
        onClose={() => setEditing(null)}
        onSaved={(goNext) => {
          const next = goNext ? nextRow(editing) : null
          refresh()
          setEditing(next)
        }}
      />
    </Space>
  )
}
