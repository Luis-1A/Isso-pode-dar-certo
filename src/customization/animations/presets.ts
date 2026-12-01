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
