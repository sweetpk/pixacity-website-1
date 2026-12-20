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

import hangoutImg from '../assets/images/hangout-space.png';
import hangoutSunsetImg from '../assets/images/hangout-sunset.png';
import hangoutGamesImg from '../assets/images/hangout-games.png';
import obstacleRushImg from '../assets/images/obstacle-rush.png';
import obstacleRushActionImg from '../assets/images/obstacle-rush-action.png';
import arenaShooterImg from '../assets/images/arena-shooter.png';
import arenaShooter3pImg from '../assets/images/arena-shooter-3p.png';

export const APP_CONFIG = {
  url: './pixacity_app/',
  ctaLabel: 'Enter Pixacity',
  shortCtaLabel: 'Open App'
};

export const HERO_CONTENT = {
  headlineStart: 'Hang out.',
  headlineHighlight: 'Play together.',
  description:
    'Private 3D rooms in your browser — proximity voice, custom avatars, zero downloads.',
  secondaryLabel: 'See the spaces',
  pills: ['Browser-based', 'Private rooms', 'Free']
};

export const SPACES_CONTENT = {
  eyebrow: 'Inside Pixacity',
  heading: 'Your room. Your spaces.',
  items: [
    {
      id: 'hangout',
      number: '01',
      badgeLabel: 'HANGOUT',
      badgeColor: '#ffd500',
      title: 'Hangout Space',
      description:
        'Meet as custom 3D avatars, talk with proximity voice, and share screens together.',
      image: hangoutImg,
      imageAlt:
        'Pixacity Hangout Space loft with teal sofa, big watch screen, café bar, and glowing Games Space portal',
      gallery: [
        {
          image: hangoutImg,
          imageAlt:
            'Pixacity Hangout Space loft with teal sofa, big watch screen, café bar, and glowing Games Space portal'
        },
        {
          image: hangoutSunsetImg,
          imageAlt:
            'Pixacity Hangout Space sunset balcony overlooking a golden sky with string lights and bar stools'
        },
        {
          image: hangoutGamesImg,
          imageAlt:
            'Pixacity Hangout Space games corner with glowing Games Space portal, Snakes & Ladders table, and retro arcade cabinets'
        }
      ],
      tags: ['Private Rooms', 'Proximity Voice', 'Screen Share']
    },
    {
      id: 'games',
      number: '02',
      badgeLabel: 'GAMES',
      badgeColor: '#2a9aff',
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
            'Pixacity Games Space sky stadium obstacle course with colorful stepping stones, hurdles, and hot-air balloons',
          gallery: [
            {
              image: obstacleRushImg,
              imageAlt:
                'Pixacity Games Space sky stadium obstacle course with colorful stepping stones, hurdles, and hot-air balloons'
            },
            {
              image: obstacleRushActionImg,
              imageAlt:
                'Pixacity Games Space Obstacle Rush player leaping across colorful stepping stones toward swinging pendulums'
            }
          ]
        },
        {
          id: 'arena-chowk',
          label: 'Arena Chowk',
          image: arenaShooterImg,
          imageAlt:
            'Pixacity Games Space courtyard and rooftop arena with bazaar stalls, chhatri pavilion, and auto-rickshaw',
          gallery: [
            {
              image: arenaShooterImg,
              imageAlt:
                'Pixacity Games Space courtyard and rooftop arena with bazaar stalls, chhatri pavilion, and auto-rickshaw'
            },
            {
              image: arenaShooter3pImg,
              imageAlt:
                'Pixacity Games Space Arena Chowk third-person action around the central chhatri pavilion and auto-rickshaw'
            }
          ]
        }
      ]
    }
  ]
};

export const AUDIENCE_CONTENT = {
  eyebrow: 'Made for',
  heading: 'Who it’s for',
  items: [
    {
      id: 'students',
      number: '01',
      title: 'College groups',
      description:
        'Host club meetings, quizzes, orientations, and presentations people actually enjoy.',
      accent: '#ff6b1a',
      accentText: '#ffffff'
    },
    {
      id: 'friends',
      number: '02',
      title: 'Friend groups',
      description:
        'Watch videos, play games, or just chill together — like hanging out in person.',
      accent: '#ffd500'
    },
    {
      id: 'teams',
      number: '03',
      title: 'Professional groups',
      description:
        'Meetings, presentations, team hangouts, and working together in a shared space.',
      accent: '#2a9aff'
    }
  ]
};

export const STEPS_CONTENT = {
  headline: 'Ready to hang out?',
  items: [
    'Create a private room',
    'Share the invite link',
    'Hang out & play'
  ],
  caption: 'Free · In your browser'
};
