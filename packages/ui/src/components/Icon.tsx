import {
  ArrowLeft,
  Bath,
  BedDouble,
  Building2,
  Calendar,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Ellipsis,
  ExternalLink,
  House,
  Image,
  ImageOff,
  Info,
  Layers,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  Menu,
  MessageCircle,
  Minus,
  Pencil,
  Phone,
  Plus,
  RotateCw,
  Ruler,
  Search,
  SearchX,
  Share2,
  SlidersHorizontal,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';

/** Conjunto único do produto (Lucide, licença ISC). Ícone novo entra aqui, nunca avulso na tela. */
export const ICONS = {
  alert: TriangleAlert,
  'arrow-left': ArrowLeft,
  bath: Bath,
  bed: BedDouble,
  building: Building2,
  calendar: Calendar,
  car: Car,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  compass: Compass,
  copy: Copy,
  ellipsis: Ellipsis,
  'external-link': ExternalLink,
  home: House,
  image: Image,
  'image-off': ImageOff,
  info: Info,
  layers: Layers,
  lock: Lock,
  mail: Mail,
  'map-pin': MapPin,
  maximize: Maximize2,
  menu: Menu,
  message: MessageCircle,
  minus: Minus,
  pencil: Pencil,
  phone: Phone,
  plus: Plus,
  retry: RotateCw,
  ruler: Ruler,
  search: Search,
  'search-x': SearchX,
  share: Share2,
  sliders: SlidersHorizontal,
  sun: Sun,
  trash: Trash2,
  upload: Upload,
  user: User,
  'wifi-off': WifiOff,
  x: X,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export const ICON_SIZES = { sm: 16, md: 20, lg: 24 } as const;
/** Traço único em todos os tamanhos. */
export const ICON_STROKE = 1.75;

export type IconProps = {
  name: IconName;
  size?: keyof typeof ICON_SIZES;
  /** Só quando o ícone é a única informação. Ao lado de texto, deixe sem: fica decorativo. */
  label?: string;
  className?: string;
};

/** Herda a cor do texto (`currentColor`). */
export function Icon({ name, size = 'md', label, className }: IconProps) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      className={['ui-icon', className].filter(Boolean).join(' ')}
      size={ICON_SIZES[size]}
      strokeWidth={ICON_STROKE}
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label, 'aria-hidden': undefined } : {})}
    />
  );
}
