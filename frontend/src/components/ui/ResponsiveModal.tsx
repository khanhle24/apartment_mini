import { useRef, type ReactNode } from 'react'
import { Button, Drawer, Flex, Grid, Modal } from 'antd'

/**
 * Modal trên máy tính, bottom sheet (Drawer dưới) trên điện thoại.
 * API rút gọn của Modal: open, title, onCancel, onOk, okText, cancelText, confirmLoading, okDanger, okDisabled,
 * cancelHidden, maskClosable, footer.
 * Nội dung form giữ nguyên; chỉ khung hiển thị đổi theo màn hình.
 */
export default function ResponsiveModal({
  open,
  title,
  onCancel,
  onOk,
  okText = 'Lưu',
  cancelText = 'Hủy',
  confirmLoading,
  okDanger,
  okDisabled,
  cancelHidden,
  maskClosable = true,
  footer,
  width = 520,
  destroyOnHidden = true,
  forceRender,
  children,
}: {
  open: boolean
  title: ReactNode
  onCancel: () => void
  onOk?: () => void
  okText?: ReactNode
  cancelText?: ReactNode
  confirmLoading?: boolean
  okDanger?: boolean
  okDisabled?: boolean
  /** Ẩn nút Hủy (hộp thoại chỉ có một nút xác nhận) */
  cancelHidden?: boolean
  /** false: bấm ra ngoài không đóng (thông tin phải đọc xong mới đóng) */
  maskClosable?: boolean
  /** null = không có chân; undefined = nút Hủy + nút chính mặc định */
  footer?: ReactNode | null
  width?: number
  destroyOnHidden?: boolean
  /** Giữ nội dung (Form) luôn được mount, như Modal forceRender */
  forceRender?: boolean
  children: ReactNode
}) {
  const screens = Grid.useBreakpoint()
  // Chốt kiểu khung (Modal / bottom sheet) trong lúc đang mở: xoay máy hay đổi cỡ cửa sổ qua 768px
  // không được tháo form ra gắn lại (mất chữ người dùng đang gõ). Chỉ đổi khi hộp thoại đang đóng.
  const desktopRef = useRef(Boolean(screens.md))
  if (!open) desktopRef.current = Boolean(screens.md)

  if (desktopRef.current) {
    return (
      <Modal
        open={open}
        title={title}
        onCancel={onCancel}
        onOk={onOk}
        okText={okText}
        cancelText={cancelText}
        confirmLoading={confirmLoading}
        okButtonProps={{ danger: okDanger, disabled: okDisabled }}
        cancelButtonProps={cancelHidden ? { style: { display: 'none' } } : undefined}
        maskClosable={maskClosable}
        footer={footer === undefined ? undefined : footer}
        width={width}
        destroyOnHidden={forceRender ? false : destroyOnHidden}
        forceRender={forceRender}
      >
        {children}
      </Modal>
    )
  }

  const defaultFooter = (
    <Flex vertical gap={8}>
      <Button
        type="primary"
        size="large"
        block
        danger={okDanger}
        loading={confirmLoading}
        disabled={okDisabled}
        onClick={onOk}
      >
        {okText}
      </Button>
      {!cancelHidden && (
        <Button size="large" block onClick={onCancel}>
          {cancelText}
        </Button>
      )}
    </Flex>
  )

  return (
    <Drawer
      open={open}
      placement="bottom"
      height="auto"
      title={title}
      onClose={onCancel}
      maskClosable={maskClosable}
      rootClassName="ui-sheet"
      destroyOnHidden={forceRender ? false : destroyOnHidden}
      forceRender={forceRender}
      styles={{ wrapper: { maxHeight: '90vh' }, body: { paddingTop: 8 } }}
      footer={
        footer === undefined ? (
          defaultFooter
        ) : Array.isArray(footer) ? (
          // Nhiều nút: xếp dọc, rộng hết khung, nút chính (cuối mảng) lên trên cùng gần ngón cái
          <div className="ui-sheet__footer">{footer}</div>
        ) : (
          footer
        )
      }
    >
      {children}
    </Drawer>
  )
}
