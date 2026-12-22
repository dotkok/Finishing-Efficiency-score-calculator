/** 1st, 2nd, 11th: the figures' own copy, so they can be tested without the page (ui/primitives.tsx is JSX). */
export const ord = (n: number) => {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};
