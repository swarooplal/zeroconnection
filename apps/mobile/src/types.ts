export interface Card {
  id: string; type: 'video' | 'bts'; title: string; thumbnailUrl: string | null; durationSec: number;
  isPaid: boolean; pricePaise: number | null; locked: boolean; language: string | null; progressSec?: number;
  description?: string; previewUrl?: string | null; liked?: boolean; inMyList?: boolean; rank?: number | null;
}
export interface Section { key: string; title: string; items: Card[] }
export interface VideoDetail extends Card {
  description: string; category: string; views: number; likes: number; liked: boolean; inMyList: boolean; progressSec: number;
  access: { allowed: boolean; reason?: string };
}
export interface Plan { id: 'A' | 'B' | 'C'; name: string; price_paise: number; validity_days: number; includes_videos: boolean; includes_photos: boolean; includes_bts: boolean }
export interface Me {
  user: { id: string; mobile: string | null; email: string | null; name: string; language: string; avatar_url: string | null };
  subscription: { planId: 'A' | 'B' | 'C'; planName: string; endsAt: string } | null;
}
export interface Photo {
  id: string; caption: string; postedAs: string; isPaid: boolean; pricePaise: number | null; locked: boolean;
  imageUrl: string | null; previewUrl?: string | null; rank?: number | null; likes: number; comments: number; liked: boolean; commentsEnabled: boolean; createdAt: string;
}
