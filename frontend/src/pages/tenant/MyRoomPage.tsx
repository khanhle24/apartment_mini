import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Avatar,
  Button,
  Card,
  DatePicker,
  Descriptions,
  List,
  Modal,
  Skeleton,
  Space,
  Typography,
} from 'antd'
import { ApartmentOutlined, CalendarOutlined, UndoOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { api, errorMessage } from '../../api/client'
import { useAuth } from '../../auth/AuthContext'
import { EmptyState, PageHeader, StatusBadge, ToneBadge } from '../../components/ui'
import MyVehiclesCard from './MyVehiclesCard'
import { type Residence } from '../../types'
import { formatDate, formatMoney, toApiDate } from '../../utils/format'

/** Người thuê: thông tin phòng, bạn cùng phòng, báo chuyển đi; người đã chuyển đi xem kết quả hoàn cọc. */
export default function MyRoomPage() {
  const { message, modal } = App.useApp()
  const queryClient = useQueryClient()
  const { reloadProfile } = useAuth()
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [leaveOn, setLeaveOn] = useState<Dayjs | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['residence'],
    queryFn: async () => (await api.get<Residence | null>('/me/residence')).data,
  })
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['residence'] })
    await reloadProfile()
  }

  const notice = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ lateNotice: boolean; daysNotice: number; requiredDays: number }>('/me/move-out-notice', {
          plannedLeaveOn: toApiDate(leaveOn),
        })
      ).data,
    onSuccess: async (n) => {
      setNoticeOpen(false)
      await refresh()
      if (n.lateNotice) {
        modal.warning({
          title: 'Đã ghi nhận, nhưng báo muộn',
          content: `Bạn báo trước ${n.daysNotice} ngày, hợp đồng yêu cầu ${n.requiredDays} ngày. Quản lý có thể cân nhắc khi hoàn cọc.`,
        })
      } else {
        message.success('Đã báo chuyển đi. Quản lý sẽ liên hệ để bàn giao phòng.')
      }
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  const cancel = useMutation({
    mutationFn: () => api.post('/me/cancel-move-out'),
    onSuccess: async () => {
      await refresh()
      message.success('Đã hủy báo chuyển đi')
    },
    onError: (err) => message.error(errorMessage(err)),
  })

  if (isLoading) {
    return (
      <div className="page">
        <Skeleton active paragraph={{ rows: 6 }} />
      </div>
    )
  }
  if (!data) {
    return (
      <div className="page page--narrow">
        <PageHeader title="Phòng của tôi" />
        <Card>
          <EmptyState
            icon={<ApartmentOutlined />}
            title="Bạn chưa được gắn vào phòng nào"
            description="Liên hệ quản lý tòa để được thêm vào hợp đồng."
          />
        </Card>
      </div>
    )
  }

  const { contract, membership, isRepresentative } = data
  const left = membership.status === 'LEFT'
  const deposit = contract.deposit

  return (
    <div className="page page--narrow">
      <PageHeader
        title={`Phòng ${contract.room.code}`}
        description={`${contract.building.name}${contract.building.address ? ` · ${contract.building.address}` : ''}`}
      />

      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        {membership.status === 'LEAVING' && (
          <Alert
            type="warning"
            showIcon
            message={`Bạn đã báo chuyển đi ngày ${formatDate(membership.plannedLeaveOn)}`}
            description="Quản lý sẽ hẹn bàn giao phòng. Nếu đổi ý, bạn có thể hủy báo chuyển đi."
            action={
              <Button size="small" icon={<UndoOutlined />} loading={cancel.isPending} onClick={() => cancel.mutate()}>
                Hủy
              </Button>
            }
          />
        )}
        {left && (
          <Alert
            type="info"
            showIcon
            message={`Bạn đã chuyển đi ngày ${formatDate(membership.leftOn)}`}
            description="Bạn vẫn xem được hóa đơn cũ và kết quả hoàn cọc."
          />
        )}

        <Card title="Thông tin thuê">
          <Descriptions column={1} size="small">
            <Descriptions.Item label="Trạng thái">
              <StatusBadge kind="residency" status={membership.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Giá phòng">{formatMoney(contract.rent)}/tháng</Descriptions.Item>
            <Descriptions.Item label="Bạn vào ở từ">{formatDate(membership.joinedOn)}</Descriptions.Item>
            <Descriptions.Item label="Hợp đồng kết thúc dự kiến">{formatDate(contract.endDate)}</Descriptions.Item>
            <Descriptions.Item label="Báo trước khi chuyển đi">{contract.noticeDays} ngày</Descriptions.Item>
            <Descriptions.Item label="Người đại diện">
              {contract.representative.fullName}
              {isRepresentative && ' (bạn)'}
            </Descriptions.Item>
          </Descriptions>
          {membership.status === 'ACTIVE' && (
            <Button
              icon={<CalendarOutlined />}
              style={{ marginTop: 12 }}
              onClick={() => {
                setLeaveOn(dayjs().add(contract.noticeDays, 'day'))
                setNoticeOpen(true)
              }}
            >
              Báo chuyển đi
            </Button>
          )}
        </Card>

        {!left && (
          <Card title={`Người ở cùng phòng (${contract.roommates.length})`}>
            <List
              dataSource={contract.roommates}
              renderItem={(m) => (
                <List.Item style={{ paddingInline: 0 }}>
                  <Space wrap>
                    <Avatar
                      size={32}
                      style={{ background: 'var(--color-primary-soft)', color: 'var(--color-primary-soft-text)' }}
                    >
                      {(m.fullName.trim().split(/\s+/).pop() ?? '').charAt(0).toUpperCase()}
                    </Avatar>
                    <Typography.Text>{m.fullName}</Typography.Text>
                    {m.id === contract.representative.id && <ToneBadge tone="primary">Đại diện</ToneBadge>}
                    {m.status === 'LEAVING' && <StatusBadge kind="residency" status="LEAVING" />}
                  </Space>
                </List.Item>
              )}
            />
          </Card>
        )}

        {!left && <MyVehiclesCard />}

        {isRepresentative && deposit && (
          <Card title="Tiền cọc" extra={<StatusBadge kind="deposit" status={deposit.status} />}>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Số tiền cọc">{formatMoney(deposit.amount)}</Descriptions.Item>
              <Descriptions.Item label="Ngày nộp">{formatDate(deposit.receivedOn)}</Descriptions.Item>
              {deposit.deductions.map((d) => (
                <Descriptions.Item key={d.id} label={`Khấu trừ: ${d.reason}`}>
                  −{formatMoney(d.amount)}
                </Descriptions.Item>
              ))}
              {deposit.status !== 'HOLDING' && (
                <Descriptions.Item label="Được hoàn lại">
                  <Typography.Text strong>{formatMoney(deposit.refundedAmount)}</Typography.Text>
                </Descriptions.Item>
              )}
            </Descriptions>
          </Card>
        )}
      </Space>

      <Modal
        open={noticeOpen}
        title="Báo chuyển đi"
        okText="Gửi báo chuyển đi"
        cancelText="Hủy"
        onOk={() => notice.mutate()}
        okButtonProps={{ disabled: !leaveOn }}
        confirmLoading={notice.isPending}
        onCancel={() => setNoticeOpen(false)}
      >
        <Typography.Paragraph>
          Hợp đồng yêu cầu báo trước <strong>{contract.noticeDays} ngày</strong>. Chọn ngày bạn dự kiến chuyển đi:
        </Typography.Paragraph>
        <DatePicker
          value={leaveOn}
          onChange={setLeaveOn}
          format="DD/MM/YYYY"
          style={{ width: '100%' }}
          inputReadOnly
          aria-label="Ngày chuyển đi dự kiến"
          disabledDate={(d) => d.isBefore(dayjs(), 'day')}
        />
      </Modal>
    </div>
  )
}
