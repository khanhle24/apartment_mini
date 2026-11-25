import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App, Button, Card, Flex, Skeleton, Typography, theme } from 'antd'
import {
  CarOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  LockOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { EmptyState, PageHeader, TimeSlotGrid } from '../../components/ui'
import type { MyPickups } from '../../types'
import { formatPlate } from '../../utils/format'

const fmt = (iso: string) => dayjs(iso).format('DD/MM/YYYY')

/**
 * Người thuê: chọn giờ lấy xe sáng mai cho từng xe đã được duyệt. Sửa / hủy được đến giờ chốt của tòa.
 * Bấm một giờ chỉ là CHỌN (chưa lưu); bấm "Xác nhận" mới gửi lên máy chủ, để chạm nhầm không đổi lịch.
 */
export default function MyPickupsPage() {
  const { message } = App.useApp()
  const { token } = theme.useToken()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const queryKey = ['pickups', 'mine']
  // Giờ đang chọn nhưng chưa xác nhận, theo từng xe
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const setDraft = (vehicleId: number, time: string | null) =>
    setDrafts((d) => {
      const next = { ...d }
      if (time) next[vehicleId] = time
      else delete next[vehicleId]
      return next
    })
  const hasDraft = Object.keys(drafts).length > 0

  // Còn giờ chưa xác nhận mà đóng tab / tải lại trang: trình duyệt hỏi lại
  useEffect(() => {
    if (!hasDraft) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasDraft])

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
    onSuccess: (d, v) => {
      message.success(`Đã lưu giờ lấy xe ${v.time}`)
      setDraft(v.vehicleId, null)
      onSuccess(d)
    },
    onError,
  })
  const cancel = useMutation({
    mutationFn: async (vehicleId: number) => (await api.delete<MyPickups>(`/me/pickups/${vehicleId}`)).data,
    onSuccess: (d, vehicleId) => {
      message.success('Đã hủy đăng ký')
      setDraft(vehicleId, null)
      onSuccess(d)
    },
    onError,
  })

  const today = data?.vehicles.filter((v) => v.todayTime) ?? []

  return (
    <div className="page page--narrow">
      <PageHeader
        title="Lịch lấy xe"
        description="Chọn giờ lấy xe buổi sáng để quản lý chuẩn bị. Mỗi xe một giờ mỗi ngày."
      />
      {isLoading || !data ? (
        <Card>
          <Skeleton active paragraph={{ rows: 5 }} />
        </Card>
      ) : data.vehicles.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CarOutlined />}
            title="Bạn chưa có xe được duyệt"
            description="Khai biển số ở mục Phòng của tôi, quản lý duyệt xong là đăng ký giờ được."
            action={
              <Button type="primary" onClick={() => navigate('/my-room')}>
                Khai xe
              </Button>
            }
          />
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
                ? `Quá ${data.cutoff} nên không sửa được nữa. Cần đổi giờ, bạn nhắn quản lý nhé. Sau 00:00 bạn đăng ký được cho ngày kế tiếp.`
                : `Sửa hoặc hủy được đến ${data.cutoff} hôm nay. Giờ lấy xe từ ${data.pickupFrom} đến ${data.pickupTo}.`
            }
          />

          <Flex vertical gap={12}>
            {data.vehicles.map((v) => {
              const saving = setTime.isPending && setTime.variables?.vehicleId === v.id
              // Giờ chọn trùng giờ đã lưu thì không còn gì để xác nhận
              const draft = drafts[v.id] && drafts[v.id] !== v.time ? drafts[v.id] : null
              return (
                <Card key={v.id} styles={{ body: { padding: 16 } }}>
                  <Flex justify="space-between" align="flex-start" gap={12} wrap>
                    <Flex gap={12} align="center" style={{ minWidth: 0 }}>
                      <CarOutlined aria-hidden style={{ fontSize: 22, color: token.colorTextSecondary }} />
                      <div style={{ minWidth: 0 }}>
                        <Typography.Text strong className="ui-num" style={{ fontSize: 17 }}>
                          {formatPlate(v.plate)}
                        </Typography.Text>
                        {v.description && (
                          <div>
                            <Typography.Text type="secondary">{v.description}</Typography.Text>
                          </div>
                        )}
                      </div>
                    </Flex>
                    {draft && !data.locked ? (
                      <Typography.Text strong style={{ color: token.colorWarningText }}>
                        <ClockCircleOutlined aria-hidden /> Đang chọn <span className="ui-num">{draft}</span> · chưa lưu
                      </Typography.Text>
                    ) : v.time ? (
                      <Typography.Text strong style={{ color: token.colorSuccess }}>
                        <CheckCircleOutlined aria-hidden /> Đã lưu <span className="ui-num">{v.time}</span>
                      </Typography.Text>
                    ) : (
                      <Typography.Text type="secondary">Chưa chọn giờ</Typography.Text>
                    )}
                  </Flex>

                  {data.locked ? (
                    !v.time && (
                      <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 13 }}>
                        Không đăng ký giờ cho ngày {fmt(data.date)}
                      </Typography.Text>
                    )
                  ) : (
                    <div style={{ marginTop: 12 }}>
                      <TimeSlotGrid
                        label={`Giờ lấy xe ${formatPlate(v.plate)}`}
                        slots={data.slots}
                        value={draft ?? v.time}
                        savedValue={v.time}
                        pendingValue={saving ? setTime.variables?.time : null}
                        disabled={saving || (cancel.isPending && cancel.variables === v.id)}
                        onChange={(time) => setDraft(v.id, time === v.time ? null : time)}
                      />
                      {draft ? (
                        <div className="ui-slot-confirm">
                          <Button
                            type="primary"
                            size="large"
                            icon={<CheckOutlined />}
                            loading={saving}
                            onClick={() => setTime.mutate({ vehicleId: v.id, time: draft })}
                          >
                            Xác nhận giờ {draft}
                          </Button>
                          <Button size="large" disabled={saving} onClick={() => setDraft(v.id, null)}>
                            {v.time ? `Giữ giờ cũ ${v.time}` : 'Bỏ chọn'}
                          </Button>
                        </div>
                      ) : (
                        v.time && (
                          <Button
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            loading={cancel.isPending && cancel.variables === v.id}
                            onClick={() => cancel.mutate(v.id)}
                            style={{ marginTop: 8 }}
                          >
                            Hủy đăng ký giờ
                          </Button>
                        )
                      )}
                    </div>
                  )}
                </Card>
              )
            })}
          </Flex>

          {today.length > 0 && (
            <Card title={`Hôm nay ${fmt(data.today)}`} style={{ marginTop: 16 }} styles={{ body: { padding: 16 } }}>
              <Flex vertical gap={8}>
                {today.map((v) => (
                  <Flex key={v.id} gap={12} align="center">
                    <Typography.Text strong className="ui-num">
                      {v.todayTime}
                    </Typography.Text>
                    <Typography.Text className="ui-num">{formatPlate(v.plate)}</Typography.Text>
                  </Flex>
                ))}
              </Flex>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
