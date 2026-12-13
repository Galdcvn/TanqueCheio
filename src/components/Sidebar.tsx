import { usePathname, useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, hitSlop, radius, spacing, touchTarget } from '../theme';
import { Icon, type IconName } from './Icon';

type SidebarContextValue = {
  open: () => void;
  close: () => void;
  toggle: () => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

const NAV_ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'Painel', icon: 'dashboard' },
  { href: '/abastecimento', label: 'Abastecimento', icon: 'fuel' },
  { href: '/dirigir', label: 'Dirigir', icon: 'route' },
  { href: '/veiculos', label: 'Veículos', icon: 'car' },
  { href: '/historico', label: 'Histórico', icon: 'list' },
  { href: '/configuracoes', label: 'Configurações', icon: 'tune' },
];

/** Backup fica de propósito no fim da sidebar: uso ocasional, fora do caminho. */
const BACKUP_ITEM: { href: string; label: string; icon: IconName } = {
  href: '/backup',
  label: 'Backup',
  icon: 'backup',
};

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  const value = useMemo<SidebarContextValue>(
    () => ({
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen((prev) => !prev),
    }),
    []
  );

  return (
    <SidebarContext.Provider value={value}>
      {children}
      <SidebarPanel visible={open} onClose={value.close} />
    </SidebarContext.Provider>
  );
}

/** Hook opcional: telas fora do provider simplesmente não mostram o menu. */
export function useSidebar(): SidebarContextValue | null {
  return useContext(SidebarContext);
}

export function SidebarButton() {
  const sidebar = useSidebar();
  if (!sidebar) return null;

  return (
    <Pressable
      style={styles.trigger}
      onPress={sidebar.open}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel="Abrir menu"
    >
      <Icon name="menu" size={22} color={color.text} />
    </Pressable>
  );
}

function SidebarPanel({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();

  const go = useCallback(
    (href: string) => {
      onClose();
      if (pathname === href) return;
      router.navigate(href);
    },
    [onClose, pathname, router]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fechar menu"
        />
        <View
          style={[
            styles.panel,
            { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
          ]}
        >
          <View style={styles.brandRow}>
            <View style={styles.brand}>
              <Text style={styles.brandTitle}>TanqueCheio</Text>
              <Text style={styles.brandSub}>Ir para</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={hitSlop}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Fechar menu"
            >
              <Icon name="close" size={20} color={color.textMuted} />
            </Pressable>
          </View>

          <View style={styles.items}>
            {NAV_ITEMS.map((item) => (
              <SidebarItem
                key={item.href}
                item={item}
                active={pathname === item.href}
                onPress={() => go(item.href)}
              />
            ))}
          </View>

          <View style={styles.footer}>
            <View style={styles.divider} />
            <Text style={styles.footerLabel}>Avançado</Text>
            <SidebarItem
              item={BACKUP_ITEM}
              active={pathname === BACKUP_ITEM.href}
              onPress={() => go(BACKUP_ITEM.href)}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function SidebarItem({
  item,
  active,
  onPress,
}: {
  item: { label: string; icon: IconName };
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.item,
        active ? styles.itemActive : null,
        pressed ? styles.itemPressed : null,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
    >
      <Icon name={item.icon} size={20} color={active ? color.text : color.textMuted} />
      <Text style={[styles.itemLabel, active ? styles.itemLabelActive : null]}>{item.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    width: '78%',
    maxWidth: 320,
    backgroundColor: color.surface,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: color.border,
    paddingHorizontal: spacing.md,
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.lg,
  },
  brand: { flex: 1 },
  close: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  brandTitle: { color: color.text, fontSize: 18, fontWeight: '800' },
  brandSub: { color: color.textMuted, fontSize: 11, marginTop: 2, letterSpacing: 0.8 },
  items: { flex: 1, gap: 2 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
  },
  itemActive: { backgroundColor: color.surfaceAlt },
  itemPressed: { opacity: 0.7 },
  itemLabel: { color: color.textMuted, fontSize: 15, fontWeight: '600' },
  itemLabelActive: { color: color.text },
  footer: { gap: spacing.xs },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: color.border,
    marginBottom: spacing.sm,
  },
  footerLabel: {
    color: color.textFaint,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.sm,
  },
  trigger: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
});
