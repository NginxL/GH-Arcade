/**
 * The service that pairs a phone with a player, or null to leave
 * phones out of the arcade: no menu option, no extra page in the build, nothing from outside.
 *
 * 'https://controller.plus' offers them. That is a decision for whoever runs the site, not a preference:
 * the build then has one more page, phone.html, that may connect to that service (build/phone-page.ts).
 * The code it runs is the pinned copy in vendor/controller-plus, apart from the arcade and only once a
 * player has asked for it. The page the phone opens is the service's own.
 */
export const PHONE_HOST: string | null = null;
