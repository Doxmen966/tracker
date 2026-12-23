import {
  Baby, Bed, Bike, BookOpen, Brain, Briefcase, Calendar, Car, Circle, Coffee, Dog, Droplet, Dumbbell, Flower2,
  Footprints, Gamepad2, GraduationCap, Heart, House, Laptop, Moon, Music, Palette, PiggyBank, Pill, Plane,
  Smartphone, Smile, Sparkles, Star, Sun, Target, Users, Utensils, Wine, type LucideIcon,
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  calendar: Calendar, moon: Moon, bed: Bed, sun: Sun, utensils: Utensils, coffee: Coffee, droplet: Droplet, wine: Wine,
  dumbbell: Dumbbell, bike: Bike, footprints: Footprints, briefcase: Briefcase, laptop: Laptop, study: GraduationCap,
  heart: Heart, pill: Pill, brain: Brain, smile: Smile, users: Users, baby: Baby, dog: Dog, house: House,
  book: BookOpen, music: Music, game: Gamepad2, palette: Palette, flower: Flower2, plane: Plane, car: Car,
  phone: Smartphone, money: PiggyBank, target: Target, star: Star, sparkles: Sparkles, circle: Circle,
};

export const iconFor = (name: string): LucideIcon => ICONS[name] ?? Circle;

/** Für dunklen Grund geprüfte Farbreihe, auch bei Farbfehlsichtigkeit unterscheidbar */
export const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
