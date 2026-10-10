import { APP_FLAVOR } from './appFlavor.generated';

export type AppFlavor = 'consumer' | 'influencer';

/** consumer = cupones. influencer = cupones + herramientas de influencer. */
export const appFlavor: AppFlavor = APP_FLAVOR === 'influencer' ? 'influencer' : 'consumer';

export const isInfluencerFlavor = appFlavor === 'influencer';
