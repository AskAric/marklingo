/** The computers of GitHub are up to three times slower. What these limits are for takes minutes, so it is noticed there, too. */
export const SLOWER = process.env.CI ? 3 : 1;
