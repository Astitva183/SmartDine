import { useEffect, type ReactNode } from 'react';
import { motion, useDragControls } from 'motion/react';
import { X } from 'lucide-react';
import { SD_MOTION } from '../../design-system/tokens';

interface SheetProps {
  titleId: string;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  closeLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  zIndex?: string;
}

/**
 * Bottom sheet on phones, centred dialog on wider screens.
 * Drag the grabber down (or press Escape, or tap outside) to close.
 */
export function Sheet({
  titleId,
  title,
  subtitle,
  onClose,
  closeLabel,
  children,
  footer,
  zIndex = 'z-40',
}: SheetProps) {
  const dragControls = useDragControls();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={SD_MOTION.micro}
      className={`sheet-overlay fixed inset-0 ${zIndex} flex items-end justify-center bg-ink/45 backdrop-blur-[2px] sm:items-center sm:p-4`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={SD_MOTION.sheet}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 100 || info.velocity.y > 600) onClose();
        }}
        className="flex max-h-[88vh] w-full max-w-md flex-col rounded-t-[28px] bg-paper text-ink shadow-lift sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex cursor-grab touch-none justify-center pt-3 pb-1 active:cursor-grabbing"
          onPointerDown={(e) => dragControls.start(e)}
          aria-hidden="true"
        >
          <span className="h-1.5 w-11 rounded-full bg-steel-3" />
        </div>

        <div className="flex items-start justify-between gap-3 px-6 pt-2 pb-3">
          <div className="min-w-0">
            <h2 id={titleId} className="font-wide text-[1.45rem] leading-tight font-bold">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-ink-2">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-2 hover:bg-steel"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">{children}</div>
        {footer && <div className="px-6 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </motion.div>
    </motion.div>
  );
}
