import type { ReactNode } from 'react'
import { Card, Empty, Grid, List, Table, type ListProps, type TableProps } from 'antd'

interface Props<T> {
  rowKey: keyof T & string
  data: T[] | undefined
  loading?: boolean
  columns: TableProps<T>['columns']
  /** Cách hiển thị một dòng dạng thẻ trên điện thoại (không cuộn ngang). */
  renderCard: (item: T) => ReactNode
  emptyText?: string
  pagination?: TableProps<T>['pagination']
}

/**
 * Bảng trên máy tính, danh sách thẻ trên điện thoại.
 * Theo ui-ux-pro-max: tránh bảng rộng làm vỡ bố cục / phải cuộn ngang trên màn hình nhỏ.
 */
export default function ResponsiveTable<T extends object>({
  rowKey,
  data,
  loading,
  columns,
  renderCard,
  emptyText = 'Chưa có dữ liệu',
  pagination = false,
}: Props<T>) {
  const screens = Grid.useBreakpoint()
  const empty = { emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} /> }

  if (screens.md) {
    return (
      <Card styles={{ body: { padding: 0 } }}>
        <Table<T>
          rowKey={rowKey}
          dataSource={data}
          loading={loading}
          columns={columns}
          pagination={pagination}
          locale={empty}
        />
      </Card>
    )
  }

  return (
    <List<T>
      loading={loading}
      pagination={(pagination || false) as ListProps<T>['pagination']}
      dataSource={data}
      locale={empty}
      rowKey={rowKey}
      renderItem={(item) => (
        <List.Item style={{ padding: 0, border: 'none', marginBottom: 12 }}>
          <Card style={{ width: '100%' }} styles={{ body: { padding: 16 } }}>
            {renderCard(item)}
          </Card>
        </List.Item>
      )}
    />
  )
}
