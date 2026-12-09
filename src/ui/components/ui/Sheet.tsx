import { ModalShell, type ModalShellProps } from '../ModalShell';

export type SheetProps = Omit<ModalShellProps, 'placement'>;

/**
 * Bottom sheet on mobile, centered dialog from `sm` up. Same a11y contract as `ModalShell`
 * (portal, focus trap, scroll lock, inert background, top-of-stack Esc) with the panel docked to
 * the bottom safe area so the virtual keyboard and thumb reach are respected.
 */
export function Sheet(props: SheetProps) {
  return <ModalShell {...props} placement="sheet" />;
}

export default Sheet;
