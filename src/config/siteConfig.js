/**
 * ============================================================================
 * FILE: src/config/siteConfig.js
 * ROLE: Landing Page Content & App Launch Configuration
 * ============================================================================
 * Centralizes all copy, space showcase metadata, and the direct app URL.
 * When `APP_CONFIG.url` is set (e.g. 'https://app.pixacity.com'), every primary
 * CTA automatically renders as a direct link to the live app.
 * ============================================================================
 */

import hangoutImg from '../assets/images/hangout-space.jpg';
import obstacleRushImg from '../assets/images/obstacle-rush.jpg';
import arenaShooterImg from '../assets/images/arena-shooter.jpg';

export const APP_CONFIG = {
  url: './pixacity_app/',
  ctaLabel: 'Enter Pixacity',
  shortCtaLabel: 'Open App'
};

export const HERO_CONTENT = {
  headline: 'Hang out. Play together.',
  description:
    'Private 3D rooms in your browser — proximity voice, custom avatars, zero downloads.',
  secondaryLabel: 'See the spaces'
};

export const SPACES_CONTENT = {
  heading: 'Your room. Your spaces.',
  items: [
    {
      id: 'hangout',
      title: 'Hangout Space',
      description:
        'Meet as custom 3D avatars, talk with proximity voice, and share screens together.',
      image: hangoutImg,
      imageAlt:
        'Pixacity Hangout Space loft with teal sofa, big watch screen, café bar, and glowing Games Space portal',
      tags: ['Private Rooms', 'Proximity Voice', 'Screen Share']
    },
    {
      id: 'games',
      title: 'Games Space',
      description:
        'Step through the portal together and jump straight into multiplayer games without leaving the room.',
      tags: ['Obstacle Rush', 'Arena Shooter', 'Same Room'],
      variants: [
        {
          id: 'obstacle-rush',
          label: 'Obstacle Rush',
          image: obstacleRushImg,
          imageAlt:
            'Pixacity Games Space sky stadium obstacle course with colorful stepping stones, hurdles, and hot-air balloons'
        },
        {
          id: 'arena-chowk',
          label: 'Arena Chowk',
          image: arenaShooterImg,
          imageAlt:
            'Pixacity Games Space courtyard and rooftop arena with bazaar stalls, chhatri pavilion, and auto-rickshaw'
        }
      ]
    }
  ]
};

export const AUDIENCE_CONTENT = {
  heading: 'Who it’s for',
  items: [
    {
      id: 'friends',
      title: 'Friend groups',
      description:
        'Watch videos, play games, or just chill together — like hanging out in person.',
      accent: '#ffd500'
    },
    {
      id: 'students',
      title: 'Student communities',
      description:
        'Host club meetings, quizzes, orientations, and presentations people actually enjoy.',
      accent: '#bae3ff'
    },
    {
      id: 'teams',
      title: 'Professional groups',
      description:
        'Meetings, presentations, team hangouts, and working together in a shared space.',
      accent: '#ffcaa3'
    }
  ]
};

export const STEPS_CONTENT = {
  items: [
    'Create a private room',
    'Share the invite link',
    'Hang out & play'
  ],
  caption: 'Free · In your browser'
};
