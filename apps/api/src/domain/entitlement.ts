export type ItemType = 'video' | 'photo' | 'bts';

export interface ActivePlan {
  id: string;
  includesVideos: boolean;
  includesPhotos: boolean;
  includesBts: boolean;
}

export type AccessReason = 'free' | 'purchased' | 'plan' | 'subscription_required' | 'upgrade_or_purchase_required';

export interface Access {
  allowed: boolean;
  reason: AccessReason;
}

/**
 * Who can open what.
 *  - Free items: any signed-in user.
 *  - Paid items: allowed if the user bought that item, or their active plan includes that content type.
 *    (Plan A = videos, Plan B = videos + photos, Plan C = videos + photos + BTS.)
 */
export function canAccess(plan: ActivePlan | null, purchased: boolean, type: ItemType, isPaid: boolean): Access {
  if (!isPaid) return { allowed: true, reason: 'free' };
  if (purchased) return { allowed: true, reason: 'purchased' };
  if (!plan) return { allowed: false, reason: 'subscription_required' };
  const included = type === 'video' ? plan.includesVideos : type === 'photo' ? plan.includesPhotos : plan.includesBts;
  return included ? { allowed: true, reason: 'plan' } : { allowed: false, reason: 'upgrade_or_purchase_required' };
}
