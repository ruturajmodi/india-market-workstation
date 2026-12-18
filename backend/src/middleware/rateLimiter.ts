import rateLimit from 'express-rate-limit';
import { serverConfig } from '../config/env';

export const apiRateLimiter = rateLimit({
  windowMs: serverConfig.rateLimitWindowMs,
  max: serverConfig.rateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many requests to market API proxy. Please retry shortly.',
  },
});
