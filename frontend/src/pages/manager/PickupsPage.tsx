import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Card, DatePicker, Empty, Flex, Skeleton, Space, Statistic, Tag, Typography } from 'antd'
import { LeftOutlined, PrinterOutlined, RightOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/client'
import { useCurrentBuilding } from '../../building/CurrentBuilding'
import PageHeader from '../../components/PageHeader'
import type { PickupDay, PickupEntry } from '../../types'
import { formatPlate } from '../../utils/format'

const fmt = (iso: string) => dayjs(iso).format('DD/MM/YYYY')

/** Quản lý: danh sách xe lấy sáng theo giờ (cùng giờ thì ai đăng ký trước xếp trước), xe chưa đăng ký ở cuối. */
export default function PickupsPage() {
  const { buildingId } = useCurrentBuilding()
  const [params, setParams] = useSearchParams()
  const dateParam = params.get('date')
  const [open, setOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['pickups', 'day', buildingId, dateParam],
    enabled: Boolean(buildingId),
    refetchInterval: 60_000,
    queryFn: async () =>
      (await api.get<PickupDay>('/pickups', { params: { buildingId, ...(dateParam && { date: dateParam }) } })).data,
  })

  const go = (date: Dayjs) => setParams({ date: date.format('YYYY-MM-DD') }, { replace: true })
  const current = data ? dayjs(data.date) : null

  // Gom theo giờ (đã sắp sẵn từ server)
  const groups = new Map<string, (PickupEntry & { time: string })[]>()
  for (const r of data?.registrations ?? []) groups.set(r.time, [...(groups.get(r.time) ?? []), r])

  const row = (e: PickupEntry, extra?: React.ReactNode) => (
    <Flex key={e.id} justify="space-between" align="center" gap={8} style={{ padding: '6px 0' }}>
      <Space size={10} wrap>
        <Typography.Text strong>{formatPlate(e.plate)}</Typography.Text>
        <Tag>Phòng {e.room}</Tag>
        <Typography.Text type="secondary">{e.owner.fullName}</Typography.Text>
      </Space>
      {extra}
    </Flex>
  )

  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHeader
        title="Lịch lấy xe"
        description={
          current ? `Ngày ${fmt(data!.date)}${data!.locked ? ' · đã chốt' : ' · đang nhận đăng ký'}` : undefined
        }
        extra={
          <Space className="no-print" wrap>
            <Button
              icon={<LeftOutlined />}
              aria-label="Ngày trước"
              disabled={!current}
              onClick={() => current && go(current.subtract(1, 'day'))}
            />
            <DatePicker
              allowClear={false}
              format="DD/MM/YYYY"
              value={current}
              open={open}
              onOpenChange={setOpen}
              onChange={(d) => d && go(d)}
              inputReadOnly
              aria-label="Chọn ngày"
            />
            <Button
              icon={<RightOutlined />}
              aria-label="Ngày sau"
              disabled={!current}
              onClick={() => current && go(current.add(1, 'day'))}
            />
            <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
              In
            </Button>
          </Space>
        }
      />

      {isLoading || !data ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <>
          <Flex gap={12} style={{ marginBottom: 16 }} wrap>
            <Card style={{ flex: 1, minWidth: 140 }} styles={{ body: { padding: 16 } }}>
              <Statistic
                title="Đã đăng ký"
                value={data.totals.registered}
                suffix={`/ ${data.totals.approvedVehicles} xe`}
              />
            </Card>
            <Card style={{ flex: 1, minWidth: 140 }} styles={{ body: { padding: 16 } }}>
              <Statistic title="Khung giờ" value={`${data.building.pickupFrom}–${data.building.pickupTo}`} />
            </Card>
            <Card style={{ flex: 1, minWidth: 140 }} styles={{ body: { padding: 16 } }}>
              <Statistic title="Giờ chốt" value={data.building.pickupCutoff} />
            </Card>
          </Flex>

          {data.registrations.length === 0 ? (
            <Card>
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có xe nào đăng ký giờ lấy cho ngày này" />
            </Card>
          ) : (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              {[...groups.entries()].map(([time, items]) => (
                <Card
                  key={time}
                  styles={{ body: { padding: '8px 16px' } }}
                  title={
                    <Space>
                      <Typography.Text strong style={{ fontSize: 18 }}>
                        {time}
                      </Typography.Text>
                      <Tag color="blue">{items.length} xe</Tag>
                    </Space>
                  }
                >
                  {items.map((e) => row(e))}
                </Card>
              ))}
            </Space>
          )}

          {data.unregistered.length > 0 && (
            <Card
              title={`Chưa đăng ký giờ (${data.unregistered.length})`}
              style={{ marginTop: 12 }}
              styles={{ body: { padding: '8px 16px' } }}
            >
              {data.unregistered.map((e) => row(e))}
            </Card>
          )}
        </>
      )}
    </div>
  )
}
