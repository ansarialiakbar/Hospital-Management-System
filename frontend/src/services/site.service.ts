import type { PublicContactSettings } from '@hms/shared';
import { apiFetch } from '@/lib/api-client';

let cachedContact: PublicContactSettings | null = null;
let inflightContactRequest: Promise<PublicContactSettings | null> | null = null;

export const siteService = {
  async getPublicContact(): Promise<PublicContactSettings | null> {
    if (cachedContact) {
      return cachedContact;
    }
    if (!inflightContactRequest) {
      inflightContactRequest = apiFetch<PublicContactSettings>('/public/contact', {
        skipAuthRefresh: true,
      })
        .then((data) => {
          cachedContact = data;
          return data;
        })
        .catch(() => null)
        .finally(() => {
          inflightContactRequest = null;
        });
    }
    return inflightContactRequest;
  },

  setCachedContact(next: PublicContactSettings): void {
    cachedContact = next;
  },

  clearPublicContactCache(): void {
    cachedContact = null;
  },
};
