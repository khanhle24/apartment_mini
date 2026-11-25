import { useDeferredValue, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  App,
  Button,
  Card,
  Col,
  Dropdown,
  Flex,
  Form,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Space,
  Typography,
} from 'antd'
import {
  ApartmentOutlined,
  DeleteOutlined,
  EditOutlined,
  MoreOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { api, errorMessage } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import { EmptyState, MoneyInput, PageHeader, ResponsiveModal, StatCard, StatusBadge } from '../../components/ui'
import { ResponsiveTable } from '../../components/ui'
import { ROOM_STATUS, type Room, type RoomList, type RoomStatus } from '../../types'
import { formatMoney } from '../../utils/format'

interface RoomForm {
  code: string
  floor?: number | null
  area?: number | null
  defaultRent?: number | null
  maxPeople?: number | null
  status?: RoomStatus
  note?: string
}

type Filter = 'ALL' | RoomStatus

const PAGE_SIZE = 20

/** Quản lý: danh sách phòng của tòa, thêm / sửa / xóa phòng tạo nhầm. */
export default function RoomsPage() {
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const { buildingId } = useCurrentBuilding()
  const [filter, setFilter] = useState<Filter>('ALL')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<Room | 'new' | null>(null)
  const [form] = Form.useForm<RoomForm>()
  // Lọc, tìm và phân trang ở server; không gọi API theo từng phím gõ
  const q = useDeferredValue(search.trim())

  const { data, isLoading } = useQuery({
    queryKey: ['rooms', buildingId, filter, q, page],
    enabled: Boolean(buildingId),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await api.get<RoomList>('/rooms', {
          params: {
            buildingId,
            status: filter === 'ALL' ? undefined : filter,
            q: q || undefined,
            page,
            pageSize: PAGE_SIZE,
          },
        })
      ).data,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['rooms', buildingId] })
  const rooms = data?.items

  const save = useMutation({
    mutationFn: async (values: RoomForm) => {
      const body = { ...values, note: values.note?.trim() || null }
      if (editing === 'new') return api.post('/rooms', { ...body, buildingId })
      const room = editing as Room
      // Chỉ gửi trạng thái khi thực sự đổi (phòng đang thuê không đổi được)
      if (body.status === room.status) delete body.status
      return api.patch(`/rooms/${room.id}`, body)
    },
    onSuccess: () => {
      message.success(editing === 'new' ? 'Đã thêm phòng' : 'Đã lưu phòng')
      setEditing(null)
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const remove = useMutation({
    mutationFn: (room: Room) => api.delete(`/rooms/${room.id}`),
    onSuccess: () => {
      message.success('Đã xóa phòng')
      refresh()
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  function open(target: Room | 'new') {
    form.resetFields()
    form.setFieldsValue(
      target === 'new'
        ? { code: '', floor: null, area: null, defaultRent: null, maxPeople: null, note: '' }
        : { ...target, note: target.note ?? '' },
    )
    setEditing(target)
  }

  function confirmDelete(room: Room) {
    modal.confirm({
      title: `Xóa phòng ${room.code}?`,
      content: 'Chỉ xóa được phòng tạo nhầm, chưa từng có người thuê hay hóa đơn. Không thể hoàn tác.',
      okText: 'Xóa phòng',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      // Lỗi đã báo bằng message ở onError; nuốt promise bị từ chối để không thành lỗi chưa xử lý
      onOk: () => remove.mutateAsync(room).catch(() => undefined),
    })
  }

  const actions = (room: Room) => ({
    items: [
      { key: 'edit', icon: <EditOutlined />, label: 'Sửa thông tin' },
      { type: 'divider' as const },
      {
        key: 'delete',
        icon: <DeleteOutlined />,
        label: 'Xóa phòng',
        danger: true,
        disabled: Boolean(room.activeContract),
      },
    ],
    onClick: ({ key }: { key: string }) => (key === 'edit' ? open(room) : confirmDelete(room)),
  })

  const statusTag = (s: RoomStatus) => <StatusBadge kind="room" status={s} />
  const tenantText = (r: Room) =>
    r.activeContract ? `${r.activeContract.representative.fullName} · ${r.activeContract.people} người` : '—'
  const isOccupied = editing !== 'new' && editing?.status === 'OCCUPIED'
  const summary = data?.summary

  return (
    <div className="page">
      <PageHeader
        title="Phòng"
        description="Trạng thái “Đang thuê” tự cập nhật khi tạo hoặc kết thúc hợp đồng."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')} disabled={!buildingId}>
            Thêm phòng
          </Button>
        }
      />

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        {(
          [
            ['Tổng số phòng', summary?.total],
            ['Đang thuê', summary?.OCCUPIED],
            ['Trống', summary?.VACANT],
            ['Đang sửa chữa', summary?.MAINTENANCE],
          ] as const
        ).map(([label, value]) => (
          <Col key={label} xs={12} md={6}>
            <StatCard label={label} value={isLoading ? '…' : (value ?? 0)} />
          </Col>
        ))}
      </Row>

      <Flex gap={12} wrap style={{ marginBottom: 16 }}>
        <Segmented<Filter>
          value={filter}
          onChange={(value) => {
            setFilter(value)
            setPage(1)
          }}
          options={[
            { value: 'ALL', label: 'Tất cả' },
            { value: 'OCCUPIED', label: 'Đang thuê' },
            { value: 'VACANT', label: 'Trống' },
            { value: 'MAINTENANCE', label: 'Sửa chữa' },
          ]}
          style={{ maxWidth: '100%', overflowX: 'auto' }}
        />
        <Input
          allowClear
          prefix={<SearchOutlined aria-hidden />}
          placeholder="Tìm mã phòng hoặc tên người thuê"
          aria-label="Tìm phòng"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          style={{ flex: '1 1 220px', maxWidth: 360 }}
        />
      </Flex>

      {data && data.summary.total === 0 ? (
        <Card>
          <EmptyState
            icon={<ApartmentOutlined />}
            title="Chưa có phòng nào"
            description="Thêm phòng để bắt đầu tạo hợp đồng và hóa đơn."
            action={
              <Button type="primary" icon={<PlusOutlined />} onClick={() => open('new')}>
                Thêm phòng
              </Button>
            }
          />
        </Card>
      ) : (
        <ResponsiveTable<Room>
          rowKey="id"
          data={rooms}
          loading={isLoading}
          pagination={
            data && data.total > PAGE_SIZE
              ? { current: page, pageSize: PAGE_SIZE, total: data.total, onChange: setPage, showSizeChanger: false }
              : false
          }
          emptyText="Không có phòng phù hợp"
          columns={[
            { title: 'Phòng', render: (_, r) => <Typography.Text strong>{r.code}</Typography.Text> },
            { title: 'Tầng', render: (_, r) => r.floor ?? '—' },
            { title: 'Trạng thái', render: (_, r) => statusTag(r.status) },
            { title: 'Người đại diện', render: (_, r) => tenantText(r) },
            {
              title: 'Giá phòng',
              align: 'right',
              render: (_, r) => formatMoney(r.activeContract?.rent ?? r.defaultRent),
            },
            {
              title: '',
              align: 'right',
              render: (_, r) => (
                <Dropdown menu={actions(r)} trigger={['click']}>
                  <Button icon={<MoreOutlined />} aria-label={`Thao tác với phòng ${r.code}`} />
                </Dropdown>
              ),
            },
          ]}
          renderCard={(r) => (
            <Space direction="vertical" size={6} style={{ width: '100%' }}>
              <Flex justify="space-between" align="center" gap={8}>
                <Typography.Text strong style={{ fontSize: 17 }}>
                  {r.code}
                  {r.floor != null && (
                    <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
                      {' '}
                      · Tầng {r.floor}
                    </Typography.Text>
                  )}
                </Typography.Text>
                {statusTag(r.status)}
              </Flex>
              <Typography.Text>{tenantText(r)}</Typography.Text>
              <Flex justify="space-between" align="center">
                <Typography.Text type="secondary">
                  {formatMoney(r.activeContract?.rent ?? r.defaultRent)}/tháng
                </Typography.Text>
                <Dropdown menu={actions(r)} trigger={['click']}>
                  <Button icon={<MoreOutlined />}>Thao tác</Button>
                </Dropdown>
              </Flex>
            </Space>
          )}
        />
      )}

      <ResponsiveModal
        open={editing !== null}
        title={editing === 'new' ? 'Thêm phòng' : `Sửa phòng ${(editing as Room | null)?.code ?? ''}`}
        okText={editing === 'new' ? 'Thêm phòng' : 'Lưu'}
        cancelText="Hủy"
        onOk={() => form.submit()}
        onCancel={() => setEditing(null)}
        confirmLoading={save.isPending}
        forceRender
      >
        <Form<RoomForm> form={form} layout="vertical" requiredMark="optional" onFinish={(v) => save.mutate(v)}>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                label="Mã phòng"
                name="code"
                rules={[{ required: true, whitespace: true, message: 'Nhập mã phòng' }]}
              >
                <Input placeholder="P301" maxLength={20} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Tầng" name="floor">
                <InputNumber min={-5} max={200} style={{ width: '100%' }} inputMode="numeric" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Diện tích (m²)" name="area">
                <InputNumber min={1} max={1000} style={{ width: '100%' }} inputMode="decimal" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Số người tối đa" name="maxPeople">
                <InputNumber min={1} max={50} style={{ width: '100%' }} inputMode="numeric" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label="Giá phòng niêm yết (đ/tháng)" name="defaultRent" extra="Gợi ý khi tạo hợp đồng mới">
            <MoneyInput min={0} step={100000} />
          </Form.Item>
          {editing !== 'new' && (
            <Form.Item
              label="Trạng thái"
              name="status"
              extra={isOccupied ? 'Phòng đang có hợp đồng nên không đổi trạng thái được.' : undefined}
            >
              <Select
                disabled={isOccupied}
                options={(isOccupied ? ['OCCUPIED'] : ['VACANT', 'MAINTENANCE']).map((s) => ({
                  value: s,
                  label: ROOM_STATUS[s as RoomStatus].label,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item label="Ghi chú" name="note">
            <Input.TextArea rows={2} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </ResponsiveModal>
    </div>
  )
}
