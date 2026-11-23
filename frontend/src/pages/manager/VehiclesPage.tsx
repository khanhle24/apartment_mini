import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Badge, Button, Flex, Input, Segmented, Space, Tag, Typography } from 'antd'
import { CheckOutlined, CloseOutlined, StopOutlined } from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import PageHeader from '../../components/PageHeader'
import ResponsiveTable from '../../components/ResponsiveTable'
import { VEHICLE_STATUS, type Vehicle, type VehicleList } from '../../types'
import { formatDate, formatPlate } from '../../utils/format'

type Filter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'

const PAGE_SIZE = 20

/** Quản lý: duyệt xe người thuê tự khai, hủy đăng ký. Thêm xe cho người ở làm ở trang hợp đồng. */
export default function VehiclesPage() {
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [filter, setFilter] = useState<Filter>('PENDING')
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['vehicles', buildingId, filter, page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<VehicleList>('/vehicles', {
          params: { buildingId, status: filter === 'ALL' ? undefined : filter, page, pageSize: PAGE_SIZE },
        })
      ).data,
  })

  const change = useMutation({
    mutationFn: ({ v, kind, reason }: { v: Vehicle; kind: 'approve' | 'reject' | 'deactivate'; reason?: string }) =>
      api.post(`/vehicles/${v.id}/${kind}`, { reason }),
    onSuccess: (_, { v, kind }) => {
      const verb = { approve: 'Đã duyệt', reject: 'Đã từ chối', deactivate: 'Đã hủy đăng ký' }[kind]
      message.success(`${verb} xe ${formatPlate(v.plate)}`)
      queryClient.invalidateQueries({ queryKey: ['vehicles', buildingId] })
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  function confirmWithReason(v: Vehicle, kind: 'reject' | 'deactivate') {
    let reason = ''
    modal.confirm({
      title: kind === 'reject' ? `Từ chối xe ${formatPlate(v.plate)}?` : `Hủy đăng ký xe ${formatPlate(v.plate)}?`,
      content: (
        <Input.TextArea
          rows={2}
          maxLength={200}
          placeholder="Lý do (không bắt buộc)"
          aria-label="Lý do"
          onChange={(e) => {
            reason = e.target.value
          }}
        />
      ),
      okText: kind === 'reject' ? 'Từ chối' : 'Hủy đăng ký',
      okButtonProps: { danger: true },
      cancelText: 'Đóng',
      onOk: () => change.mutateAsync({ v, kind, reason: reason.trim() || undefined }).catch(() => undefined),
    })
  }

  const pending = data?.summary.PENDING ?? 0
  const rows = data?.items

  const actions = (v: Vehicle, block = false) => (
    <Space wrap style={block ? { width: '100%' } : undefined}>
      {v.status === 'PENDING' && (
        <>
          <Button type="primary" icon={<CheckOutlined />} onClick={() => change.mutate({ v, kind: 'approve' })}>
            Duyệt
          </Button>
          <Button danger icon={<CloseOutlined />} onClick={() => confirmWithReason(v, 'reject')}>
            Từ chối
          </Button>
        </>
      )}
      {v.status === 'APPROVED' && (
        <Button icon={<StopOutlined />} onClick={() => confirmWithReason(v, 'deactivate')}>
          Hủy đăng ký
        </Button>
      )}
    </Space>
  )
  const statusTag = (v: Vehicle) => <Tag color={VEHICLE_STATUS[v.status].color}>{VEHICLE_STATUS[v.status].label}</Tag>

  return (
    <div className="page">
      <PageHeader
        title="Xe đăng ký"
        description="Chỉ xe đã duyệt mới được đăng ký giờ lấy xe. Muốn thêm xe cho người ở, vào trang hợp đồng của phòng."
      />
      <Flex style={{ marginBottom: 16 }}>
        <Segmented<Filter>
          value={filter}
          onChange={(value) => {
            setFilter(value)
            setPage(1)
          }}
          options={[
            {
              value: 'PENDING',
              label: (
                <Badge count={pending} size="small" offset={[8, -2]}>
                  Chờ duyệt
                </Badge>
              ),
            },
            { value: 'APPROVED', label: 'Đã duyệt' },
            { value: 'REJECTED', label: 'Bị từ chối' },
            { value: 'ALL', label: 'Tất cả' },
          ]}
        />
      </Flex>
      <ResponsiveTable<Vehicle>
        rowKey="id"
        data={rows}
        pagination={
          data && data.total > PAGE_SIZE
            ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
            : false
        }
        loading={isLoading}
        emptyText={filter === 'PENDING' ? 'Không có xe nào chờ duyệt' : 'Không có xe'}
        columns={[
          {
            title: 'Biển số',
            render: (_, v) => (
              <Typography.Text strong style={{ fontFamily: 'monospace', fontSize: 15 }}>
                {formatPlate(v.plate)}
              </Typography.Text>
            ),
          },
          { title: 'Mô tả', render: (_, v) => v.description || '—' },
          { title: 'Chủ xe', render: (_, v) => `${v.owner.fullName} · ${v.roomCode}` },
          { title: 'Ngày khai', render: (_, v) => formatDate(v.createdAt) },
          { title: 'Trạng thái', render: (_, v) => statusTag(v) },
          { title: '', align: 'right', render: (_, v) => actions(v) },
        ]}
        renderCard={(v) => (
          <Space direction="vertical" size={6} style={{ width: '100%' }}>
            <Flex justify="space-between" align="center">
              <Typography.Text strong style={{ fontFamily: 'monospace', fontSize: 17 }}>
                {formatPlate(v.plate)}
              </Typography.Text>
              {statusTag(v)}
            </Flex>
            <Typography.Text>
              {v.owner.fullName} · Phòng {v.roomCode}
            </Typography.Text>
            {v.description && <Typography.Text type="secondary">{v.description}</Typography.Text>}
            {actions(v, true)}
          </Space>
        )}
      />
    </div>
  )
}
