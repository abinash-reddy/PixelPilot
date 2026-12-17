import {
  Activity, ArrowLeft, ArrowRight, Award, Bell, Bookmark, Calendar, Camera, ChartColumn, Check, CircleHelp, Clock, Coffee,
  Compass, CreditCard, DollarSign, Download, Eye, FileText, Flame, Folder, Gift, Globe, Heart, House, Image as ImageIcon, Info,
  Layers, LayoutGrid, Leaf, List, Lock, LogOut, Mail, MapPin, Menu, MessageCircle, Mic, Minus, Moon, Music, Package, Pencil,
  Phone, Play, Plus, Search, Settings, Share2, Shield, ShoppingBag, ShoppingCart, SlidersHorizontal, Sparkles, Star, Sun, Tag,
  Target, Trash2, TrendingDown, TrendingUp, Truck, Upload, User, Users, Utensils, Video, Wallet, X, Zap, type LucideIcon,
} from "lucide-react";
import type { IconName } from "@/lib/schemas/components";

/** Whitelisted icon set. The model picks a name; it can never inject markup. */
export const ICONS: Record<IconName, LucideIcon> = {
  home: House, search: Search, user: User, settings: Settings, cart: ShoppingCart, bag: ShoppingBag, heart: Heart, star: Star,
  bell: Bell, menu: Menu, back: ArrowLeft, forward: ArrowRight, close: X, plus: Plus, minus: Minus, check: Check,
  filter: SlidersHorizontal, "map-pin": MapPin, clock: Clock, calendar: Calendar, "credit-card": CreditCard, wallet: Wallet,
  truck: Truck, package: Package, utensils: Utensils, coffee: Coffee, camera: Camera, image: ImageIcon, mail: Mail, phone: Phone,
  message: MessageCircle, lock: Lock, eye: Eye, chart: ChartColumn, "trending-up": TrendingUp, "trending-down": TrendingDown,
  dollar: DollarSign, users: Users, folder: Folder, file: FileText, download: Download, upload: Upload, share: Share2, edit: Pencil,
  trash: Trash2, bookmark: Bookmark, tag: Tag, gift: Gift, globe: Globe, zap: Zap, shield: Shield, help: CircleHelp, info: Info,
  logout: LogOut, grid: LayoutGrid, list: List, play: Play, music: Music, video: Video, mic: Mic, sun: Sun, moon: Moon,
  activity: Activity, target: Target, layers: Layers, compass: Compass, sparkles: Sparkles, flame: Flame, leaf: Leaf, award: Award,
};

export function Icon({ name, size = 18, className }: { name?: string; size?: number; className?: string }) {
  const Component = name ? ICONS[name as IconName] : undefined;
  if (!Component) return null;
  return <Component size={size} strokeWidth={1.75} className={className} aria-hidden />;
}
