import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Card, Empty, Flex, Select, Skeleton, Space, Tag, Typography } from 'antd'
import { CarOutlined, ClockCircleOutlined, DeleteOutlined, LockOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { api, errorMessage } from '../../api/client'
import PageHeader from '../../components/PageHeader'
import type { MyPickups } from '../../types'
import { formatPlate } from '../../utils/format'

const fmt = (iso: string) => dayjs(iso).format('DD/MM/YYYY')

/** Người thuê: chọn giờ lấy xe sáng mai cho từng xe đã được duyệt. Sửa / hủy được đến giờ chốt của tòa. */
export default function MyPickupsPage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const queryKey = ['pickups', 'mine']

  const { data, isLoading } = useQuery({
    queryKey,
    // Mở lại trang sau giờ chốt / sau nửa đêm thì dữ liệu phải mới
    staleTime: 0,
    refetchInterval: 60_000,
    queryFn: async () => (await api.get<MyPickups>('/me/pickups')).data,
  })

  const onSuccess = (next: MyPickups) => queryClient.setQueryData(queryKey, next)
  const onError = (err: unknown) => message.error(errorMessage(err))
  const setTime = useMutation({
    mutationFn: async (v: { vehicleId: number; time: string }) =>
      (await api.put<MyPickups>(`/me/pickups/${v.vehicleId}`, { time: v.time })).data,
    onSuccess: (d) => {
      message.success('Đã lưu giờ lấy xe')
      onSuccess(d)
    },
    onError,
  })
  const cancel = useMutation({
    mutationFn: async (vehicleId: number) => (await api.delete<MyPickups>(`/me/pickups/${vehicleId}`)).data,
    onSuccess: (d) => {
      message.success('Đã hủy đăng ký')
      onSuccess(d)
    },
    onError,
  })

  const today = data?.vehicles.filter((v) => v.todayTime) ?? []

  return (
    <div className="page" style={{ maxWidth: 640 }}>
      <PageHeader
        title="Lịch lấy xe"
        description="Chọn giờ lấy xe buổi sáng để quản lý chuẩn bị. Mỗi xe một giờ mỗi ngày."
      />
      {isLoading || !data ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : data.vehicles.length === 0 ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Bạn chưa có xe nào được duyệt. Hãy khai biển số ở mục Phòng của tôi, quản lý duyệt xong sẽ đăng ký giờ được."
          >
            <Button type="primary" onClick={() => navigate('/my-room')}>
              Đến Phòng của tôi
            </Button>
          </Empty>
        </Card>
      ) : (
        <>
          <Alert
            style={{ marginBottom: 16 }}
            type={data.locked ? 'warning' : 'info'}
            showIcon
            icon={data.locked ? <LockOutlined /> : <ClockCircleOutlined />}
            message={
              data.locked ? `Đã chốt danh sách ngày ${fmt(data.date)}` : `Đăng ký cho ngày mai ${fmt(data.date)}`
            }
            description={
              data.locked
                ? `Quá ${data.cutoff} nên không sửa được nữa. Sau 00:00 bạn đăng ký được cho ngày kế tiếp.`
                : `Sửa hoặc hủy được đến ${data.cutoff} hôm nay. Giờ lấy xe từ ${data.pickupFrom} đến ${data.pickupTo}.`
            }
          />

          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {data.vehicles.map((v) => (
              <Card key={v.id} styles={{ body: { padding: 16 } }}>
                <Flex justify="space-between" align="center" gap={12} wrap>
                  <Space size={12} align="center">
                    <CarOutlined style={{ fontSize: 22 }} />
                    <div>
                      <Typography.Text strong style={{ fontSize: 17 }}>
                        {formatPlate(v.plate)}
                      </Typography.Text>
                      {v.description && (
                        <div>
                          <Typography.Text type="secondary">{v.description}</Typography.Text>
                        </div>
                      )}
                    </div>
                  </Space>
                  <Space size={8}>
                    <Select
                      aria-label={`Giờ lấy xe ${v.plate}`}
                      placeholder="Chọn giờ"
                      value={v.time ?? undefined}
                      disabled={data.locked}
                      loading={setTime.isPending && setTime.variables?.vehicleId === v.id}
                      onChange={(time) => setTime.mutate({ vehicleId: v.id, time })}
                      options={data.slots.map((s) => ({ value: s, label: s }))}
                      style={{ width: 110 }}
                      size="large"
                    />
                    {v.time && !data.locked && (
                      <Button
                        aria-label="Hủy đăng ký"
                        icon={<DeleteOutlined />}
                        loading={cancel.isPending && cancel.variables === v.id}
                        onClick={() => cancel.mutate(v.id)}
                      />
                    )}
                  </Space>
                </Flex>
                {!v.time && !data.locked && (
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Chưa đăng ký giờ cho ngày {fmt(data.date)}
                  </Typography.Text>
                )}
              </Card>
            ))}
          </Space>

          {today.length > 0 && (
            <Card title={`Hôm nay ${fmt(data.today)}`} style={{ marginTop: 16 }} styles={{ body: { padding: 16 } }}>
              <Space direction="vertical" size={8}>
                {today.map((v) => (
                  <Flex key={v.id} gap={8} align="center">
                    <Tag color="blue">{v.todayTime}</Tag>
                    <Typography.Text>{formatPlate(v.plate)}</Typography.Text>
                  </Flex>
                ))}
              </Space>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
