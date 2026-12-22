// Ícones e cores das categorias: a lista é a do back
// (backend/internal/categories/options.json, que valida o que chega). Aqui
// só o rosto de cada nome. Ícone novo: nome no JSON + entrada em FACES, com o
// import nomeado (nada de `import *` nem import dinâmico: traria a
// biblioteca inteira para o bundle). Esquecer o FACES quebra o teste.
import {
  Apple,
  Baby,
  Bath,
  BedDouble,
  Bike,
  Calendar,
  Car,
  Cat,
  ChefHat,
  Coffee,
  CookingPot,
  Dog,
  Droplets,
  Dumbbell,
  Ellipsis,
  Fan,
  FileText,
  Fish,
  Flame,
  Flower2,
  Gift,
  Hammer,
  Heart,
  HeartPulse,
  House,
  Key,
  Lamp,
  Laptop,
  Lightbulb,
  Lock,
  Mail,
  Package,
  PawPrint,
  Pill,
  Receipt,
  Recycle,
  Refrigerator,
  Shirt,
  ShoppingBasket,
  ShoppingCart,
  Sofa,
  Sparkles,
  SprayCan,
  Sprout,
  Trash2,
  Trees,
  Users,
  Utensils,
  Wallet,
  WashingMachine,
  Wifi,
  Wind,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import options from '../../../backend/internal/categories/options.json'

/** nome do Lucide (kebab-case) → [componente, rótulo] */
const FACES: Record<string, [LucideIcon, string]> = {
  house: [House, 'Casa'],
  sofa: [Sofa, 'Sala'],
  'bed-double': [BedDouble, 'Quarto'],
  bath: [Bath, 'Banheiro'],
  lamp: [Lamp, 'Luminária'],
  utensils: [Utensils, 'Refeições'],
  'cooking-pot': [CookingPot, 'Cozinhar'],
  'chef-hat': [ChefHat, 'Cozinha'],
  refrigerator: [Refrigerator, 'Geladeira'],
  coffee: [Coffee, 'Café'],
  apple: [Apple, 'Frutas'],
  sparkles: [Sparkles, 'Limpeza'],
  'spray-can': [SprayCan, 'Produtos'],
  droplets: [Droplets, 'Água'],
  'trash-2': [Trash2, 'Lixo'],
  recycle: [Recycle, 'Reciclagem'],
  'washing-machine': [WashingMachine, 'Lavanderia'],
  shirt: [Shirt, 'Roupas'],
  wind: [Wind, 'Varal'],
  'shopping-cart': [ShoppingCart, 'Mercado'],
  'shopping-basket': [ShoppingBasket, 'Feira'],
  package: [Package, 'Encomendas'],
  receipt: [Receipt, 'Contas'],
  wallet: [Wallet, 'Finanças'],
  wrench: [Wrench, 'Manutenção'],
  hammer: [Hammer, 'Reparos'],
  lightbulb: [Lightbulb, 'Iluminação'],
  zap: [Zap, 'Energia'],
  flame: [Flame, 'Gás'],
  fan: [Fan, 'Ventilação'],
  key: [Key, 'Chaves'],
  lock: [Lock, 'Segurança'],
  sprout: [Sprout, 'Plantas'],
  'flower-2': [Flower2, 'Flores'],
  trees: [Trees, 'Jardim'],
  dog: [Dog, 'Cachorro'],
  cat: [Cat, 'Gato'],
  'paw-print': [PawPrint, 'Pets'],
  fish: [Fish, 'Peixes'],
  baby: [Baby, 'Bebê'],
  'heart-pulse': [HeartPulse, 'Saúde'],
  pill: [Pill, 'Remédios'],
  dumbbell: [Dumbbell, 'Exercício'],
  users: [Users, 'Família'],
  heart: [Heart, 'Casal'],
  gift: [Gift, 'Presentes'],
  calendar: [Calendar, 'Agenda'],
  mail: [Mail, 'Correio'],
  'file-text': [FileText, 'Documentos'],
  laptop: [Laptop, 'Computador'],
  wifi: [Wifi, 'Internet'],
  car: [Car, 'Carro'],
  bike: [Bike, 'Bicicleta'],
  ellipsis: [Ellipsis, 'Outros'],
}

const COLOR_NAMES: Record<string, string> = {
  '#4F7CD9': 'Azul',
  '#6C6FD8': 'Anil',
  '#8B5CD6': 'Roxo',
  '#D2559A': 'Rosa',
  '#D9534F': 'Vermelho',
  '#E07B2E': 'Laranja',
  '#C99A1E': 'Mostarda',
  '#7FA632': 'Lima',
  '#2F9E6E': 'Verde',
  '#2FA6B8': 'Turquesa',
  '#9A7560': 'Terra',
  '#6B7A8F': 'Grafite',
}

export type IconOption = { name: string; Icon: LucideIcon; label: string }

/** os ícones aceitos, na ordem do JSON */
export const ICONS: IconOption[] = options.icons.map((name) => {
  const [Icon, label] = FACES[name] ?? [Ellipsis, name]
  return { name, Icon, label }
})

/** as cores aceitas, na ordem do JSON */
export const COLORS: string[] = options.colors

export const colorName = (hex: string) => COLOR_NAMES[hex] ?? 'Cor'

/** o componente do ícone; nome que saiu da lista cai no genérico */
export const iconOf = (name: string): LucideIcon => FACES[name]?.[0] ?? Ellipsis

export const iconLabel = (name: string) => FACES[name]?.[1] ?? 'Outros'
