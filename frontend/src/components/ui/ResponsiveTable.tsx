import type { ReactNode } from 'react'
import { Card, Grid, List, Skeleton, Table, type ListProps, type TableProps } from 'antd'
import EmptyState from './EmptyState'

interface Props<T> {
  rowKey: keyof T & string
  data: T[] | undefined
  loading?: boolean
  columns: TableProps<T>['columns']
  /** Cách hiển thị một dòng dạng thẻ trên điện thoại (không cuộn ngang). */
  renderCard: (item: T) => ReactNode
  /** Câu ngắn khi không có dữ liệu (dùng khi không truyền emptyState) */
  emptyText?: string
  /** Màn trống đầy đủ (EmptyState) */
  emptyState?: ReactNode
  pagination?: TableProps<T>['pagination']
  /** Số dòng Skeleton khi tải lần đầu */
  skeletonRows?: number
}

/**
 * Bảng trên máy tính (≥ 768px), danh sách thẻ trên điện thoại.
 * - Tải lần đầu (chưa có dữ liệu): Skeleton đúng hình nội dung.
 * - Tải lại khi đã có dữ liệu: giữ nguyên nội dung, không làm mờ cả bảng (ui-spec mục 2).
 */
export default function ResponsiveTable<T extends object>({
  rowKey,
  data,
  loading,
  columns,
  renderCard,
  emptyText = 'Chưa có dữ liệu',
  emptyState,
  pagination = false,
  skeletonRows = 5,
}: Props<T>) {
  const screens = Grid.useBreakpoint()
  const firstLoad = Boolean(loading) && data === undefined
  const empty = { emptyText: emptyState ?? <EmptyState compact title={emptyText} /> }

  if (firstLoad) {
    return screens.md ? (
      <Card styles={{ body: { padding: 16 } }}>
        <Skeleton active title={false} paragraph={{ rows: skeletonRows }} />
      </Card>
    ) : (
      <div className="ui-card-list" aria-busy="true">
        {Array.from({ length: Math.min(skeletonRows, 3) }, (_, i) => (
          <div key={i} className="ui-row-card">
            <Skeleton active title={{ width: '40%' }} paragraph={{ rows: 2 }} />
          </div>
        ))}
      </div>
    )
  }

  if (screens.md) {
    return (
      <Card styles={{ body: { padding: 0 } }}>
        <Table<T>
          rowKey={rowKey}
          dataSource={data}
          columns={columns}
          pagination={pagination}
          locale={empty}
          scroll={{ x: 'max-content' }}
        />
      </Card>
    )
  }

  return (
    <List<T>
      pagination={(pagination || false) as ListProps<T>['pagination']}
      dataSource={data}
      locale={empty}
      rowKey={rowKey}
      split={false}
      renderItem={(item) => (
        <List.Item style={{ padding: 0, border: 'none', marginBottom: 12 }}>
          <div className="ui-row-card" style={{ width: '100%' }}>
            {renderCard(item)}
          </div>
        </List.Item>
      )}
    />
  )
}
