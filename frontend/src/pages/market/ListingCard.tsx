import { Card, Flex, Tag, Typography, theme } from 'antd'
import { PictureOutlined } from '@ant-design/icons'
import { LISTING_CATEGORY, LISTING_STATUS, type ListingRow } from '../../types'
import { formatDate, priceLabel } from '../../utils/format'

/** Thẻ bài đăng trong lưới chợ: ảnh đầu tiên, giá, tiêu đề, người bán và hạn bán. */
export default function ListingCard({ listing, onOpen }: { listing: ListingRow; onOpen: () => void }) {
  const { token } = theme.useToken()
  const inactive = listing.status !== 'ACTIVE'
  return (
    <Card
      hoverable
      onClick={onOpen}
      styles={{ body: { padding: 12 } }}
      style={{ height: '100%', opacity: inactive ? 0.75 : 1 }}
      cover={
        listing.cover ? (
          <img
            src={listing.cover.url}
            alt={listing.title}
            loading="lazy"
            style={{ height: 150, width: '100%', objectFit: 'cover' }}
          />
        ) : (
          // Card ép phần ảnh bìa thành display:block nên Flex phải nằm trong một khối riêng
          <div>
            <Flex
              align="center"
              justify="center"
              style={{ height: 150, background: token.colorPrimaryBg, color: token.colorPrimary, fontSize: 36 }}
            >
              <PictureOutlined />
            </Flex>
          </div>
        )
      }
    >
      <Flex gap={4} wrap style={{ marginBottom: 6, minHeight: 22 }}>
        {inactive && <Tag color={LISTING_STATUS[listing.status].color}>{LISTING_STATUS[listing.status].label}</Tag>}
        {listing.isMoveOutSale && <Tag color="purple">Pass đồ</Tag>}
        {listing.condition === 'NEW' && <Tag color="cyan">Mới</Tag>}
        {listing.status === 'ACTIVE' && listing.available === 0 && <Tag color="orange">Đang được giữ hết</Tag>}
      </Flex>
      <Typography.Text strong style={{ fontSize: 17, color: listing.price === 0 ? token.colorSuccess : undefined }}>
        {priceLabel(listing.price)}
      </Typography.Text>
      <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: '4px 0', minHeight: 44 }}>
        {listing.title}
      </Typography.Paragraph>
      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
        {LISTING_CATEGORY[listing.category]} · còn {listing.available}
      </Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {listing.seller.fullName}
        {listing.seller.roomCode ? ` · ${listing.seller.roomCode}` : ''} · đến {formatDate(listing.expiresAt)}
      </Typography.Text>
    </Card>
  )
}
