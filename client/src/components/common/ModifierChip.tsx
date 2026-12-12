import { Chip } from '../ui/Chip';

interface ModifierChipProps {
  modifier: string;
  onRemove?: () => void;
  disabled?: boolean;
}

export function ModifierChip({ modifier, onRemove, disabled = false }: ModifierChipProps) {
  return <Chip label={modifier} size="md" onRemove={onRemove} disabled={disabled} />;
}
