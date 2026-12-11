import { z } from 'zod';

// Query values arrive as strings (or arrays, for ?city=a&city=b). Everything is
// checked here, so the rest of the app can trust its types.
// (Nest equivalent: a DTO with ValidationPipe.)
const price = z
  .string('must be given once')
  // A plain regex because Number('') and Number(' ') are 0, and '1e9' or '0x1A'
  // would also be accepted by Number().
  .regex(/^\d{1,9}(\.\d{1,2})?$/, 'must be a non-negative number')
  .transform(Number)
  .optional();

export const hotelQuerySchema = z
  .object({
    city: z
      .string('is required and must be given once')
      .trim()
      .toLowerCase() // "Delhi" and "delhi" share one Redis key
      .transform((v) => v.replace(/\s+/g, ' '))
      // The city ends up in a Redis key and a workflow ID, so restrict it.
      .pipe(z.string().max(50, 'is too long').regex(/^\p{L}[\p{L}\p{M} .'-]*$/u, 'is required and must be a city name')),
    minPrice: price,
    maxPrice: price,
  })
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, {
    path: ['minPrice'],
    message: 'must not be greater than maxPrice',
  });
