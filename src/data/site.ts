export const prompt = { user: 'ankit', host: 'kataria' };

export const socials = [
  { name: 'github', url: 'https://github.com/ankitkataria' },
  { name: 'linkedin', url: 'https://www.linkedin.com/in/ankitkataria28/' },
  { name: 'x', url: 'https://x.com/ankitkataria28' },
  { name: 'email', url: 'mailto:ankitkataria28@gmail.com' },
];

export const resumeUrl = '/resume/resume.pdf';

// Printed by `whoami` (neofetch-style) when the site opens.
export const profile = {
  name: 'Ankit Kataria',
  photo: '/assets/img/profile.jpg',
  details: [
    ['Education', 'B.Tech, IIT Roorkee (2020)'],
    ['Interests', 'Photography, Music, Speedcubing'],
  ],
};

// Status lines next to the photo on the homepage. Uptime counts from careerStart (YYYY-MM).
const careerStart = '2020-08';
const yearsSince = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const now = new Date();
  return Math.floor((now.getFullYear() * 12 + now.getMonth() - (y * 12 + m - 1)) / 12);
};
export const status = [
  ['status', 'compiling… ♪ lo-fi on loop'],
  ['uptime', `${yearsSince(careerStart)} years · bengaluru`],
] as const;
