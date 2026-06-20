// Dedicated Redis connection token for the health module, kept independent of
// the checkout module so a health probe never depends on checkout wiring.
export const HEALTH_REDIS_CLIENT = 'HEALTH_REDIS_CLIENT';
