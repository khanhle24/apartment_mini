import { Flex, Typography } from 'antd'
import { PictureOutlined } from '@ant-design/icons'
import { LeavingBadge, StatusBadge, ToneBadge } from '../../components/ui'
import { LISTING_CATEGORY, type ListingRow } from '../../types'
import { formatDate, priceLabel } from '../../utils/format'

/**
 * Thẻ bài đăng trong lưới chợ (ui-spec 4.8): ảnh 1:1, badge trên góc ảnh, giá, tiêu đề 2 dòng, người bán và hạn.
 * Bài hết hàng / hết hạn / bị gỡ: ảnh chuyển xám, chữ giữ nguyên độ tương phản.
 */
export default function ListingCard({ listing, onOpen }: { listing: ListingRow; onOpen: () => void }) {
  const inactive = listing.status !== 'ACTIVE'
  const heldOut = listing.status === 'ACTIVE' && listing.available === 0
  return (
    <button
      type="button"
      className="ui-row-card listing-card"
      onClick={onOpen}
      aria-label={`${listing.title}, ${priceLabel(listing.price)}`}
    >
      <div className={inactive ? 'listing-card__media listing-card__media--inactive' : 'listing-card__media'}>
        {listing.cover ? (
          <img src={listing.cover.url} alt="" loading="lazy" />
        ) : (
          <Flex align="center" justify="center" className="listing-card__placeholder" aria-hidden="true">
            <PictureOutlined />
          </Flex>
        )}
        <Flex gap={4} wrap className="listing-card__badges">
          {inactive && <StatusBadge kind="listing" status={listing.status} />}
          {listing.isMoveOutSale && <LeavingBadge />}
          {heldOut && <ToneBadge tone="warning">Đang được giữ hết</ToneBadge>}
        </Flex>
      </div>
      <div className="listing-card__body">
        <Typography.Text
          strong
          className="ui-num"
          style={{ fontSize: 17, color: listing.price === 0 ? 'var(--color-accent)' : undefined }}
        >
          {priceLabel(listing.price)}
        </Typography.Text>
        <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: '2px 0 4px', minHeight: 44 }}>
          {listing.title}
        </Typography.Paragraph>
        <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
          {LISTING_CATEGORY[listing.category]}
          {listing.condition === 'NEW' ? ' · Mới' : ''} · còn {listing.available}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {listing.seller.fullName}
          {listing.seller.roomCode ? ` · ${listing.seller.roomCode}` : ''} · đến {formatDate(listing.expiresAt)}
        </Typography.Text>
      </div>
    </button>
  )
}
