import type { Transition, Variants } from 'framer-motion';

export const MOTION_EASE = [0.16, 1, 0.3, 1] as const;

export const fastTransition: Transition = {
  duration: 0.18,
  ease: MOTION_EASE,
};

export const modalTransition: Transition = {
  duration: 0.24,
  ease: MOTION_EASE,
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.22, ease: MOTION_EASE } },
  exit: { opacity: 0, y: -4, transition: { duration: 0.14, ease: MOTION_EASE } },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: MOTION_EASE },
  },
};

export const drawerSlideVariants: Variants = {
  initial: { x: '100%' },
  animate: { x: 0, transition: { duration: 0.24, ease: MOTION_EASE } },
  exit: { x: '100%', transition: { duration: 0.18, ease: MOTION_EASE } },
};

export const modalScaleVariants: Variants = {
  initial: { opacity: 0, scale: 0.97, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0, transition: modalTransition },
  exit: { opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: MOTION_EASE } },
};

export const cartItemVariants: Variants = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: MOTION_EASE } },
  exit: { opacity: 0, x: 18, scale: 0.96, transition: { duration: 0.16, ease: MOTION_EASE } },
};

export const stepPanelVariants: Variants = {
  initial: { opacity: 0, x: 10 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.22, ease: MOTION_EASE } },
  exit: { opacity: 0, x: -10, transition: { duration: 0.14, ease: MOTION_EASE } },
};

export const popSpringTransition: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 26,
};

export const celebrationBadgeVariants: Variants = {
  initial: { opacity: 0, scale: 0.65, rotate: -10 },
  animate: {
    opacity: 1,
    scale: 1,
    rotate: 0,
    transition: { type: 'spring', stiffness: 360, damping: 20 },
  },
};

