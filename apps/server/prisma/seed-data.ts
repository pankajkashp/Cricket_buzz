/**
 * Fictional franchises and players for the always-live demo match.
 * None of these are real cricketers. Order in each list = batting order.
 * A name can change, an id never: stored games point to it. So the ids still carry the first names of the teams.
 */
export type SeedPlayer = { name: string; role: 'BAT' | 'BOWL' | 'AR' | 'WK'; bowlingRating: number };
export type SeedTeam = { id: string; name: string; shortName: string; colour: string; players: SeedPlayer[] };

const squad = (names: string[]): SeedPlayer[] => {
  // Same shape for every team: 4 batters, a keeper, 2 all-rounders, 4 bowlers (6 bowling options).
  const roles: SeedPlayer['role'][] = ['BAT', 'BAT', 'BAT', 'BAT', 'WK', 'AR', 'AR', 'BOWL', 'BOWL', 'BOWL', 'BOWL'];
  const ratings = [0, 0, 0, 0, 0, 55, 60, 70, 75, 80, 85];
  if (names.length !== 11) throw new Error('a squad needs exactly 11 players');
  return names.map((name, i) => ({ name, role: roles[i]!, bowlingRating: ratings[i]! }));
};

export const TEAMS: SeedTeam[] = [
  {
    id: 'kon',
    name: 'Mumbai Tides',
    shortName: 'MUM',
    colour: '#C2410C',
    players: squad([
      'Aarav Kulkarni', 'Neel Desai', 'Ishaan Patwardhan', 'Rohan Sawant', 'Kabir Naik',
      'Omkar Gawde', 'Tejas Prabhu', 'Yash Mhatre', 'Siddhesh Kamat', 'Parth Shirodkar', 'Varun Bhonsle',
    ]),
  },
  {
    id: 'dec',
    name: 'Hyderabad Comets',
    shortName: 'HYD',
    colour: '#0F766E',
    players: squad([
      'Arjun Vemula', 'Karthik Nallapati', 'Sai Teja Gandham', 'Vivek Sundaram', 'Pranav Kodali',
      'Harsha Bandaru', 'Nikhil Chilukuri', 'Abhinav Thota', 'Ravi Kiran Peddi', 'Sandeep Mallela', 'Charan Yerra',
    ]),
  },
  {
    id: 'thr',
    name: 'Jaipur Falcons',
    shortName: 'JAI',
    colour: '#A16207',
    players: squad([
      'Devendra Rathore', 'Kunal Shekhawat', 'Manav Bhati', 'Lakshya Chundawat', 'Hardik Solanki',
      'Jaiveer Ranawat', 'Pratap Deora', 'Mahipal Jodha', 'Rajat Bika', 'Bhavesh Mertiya', 'Surajmal Hada',
    ]),
  },
  {
    id: 'gng',
    name: 'Varanasi Strikers',
    shortName: 'VAR',
    colour: '#7E22CE',
    players: squad([
      'Anirudh Tripathi', 'Shashank Upadhyay', 'Aditya Rai', 'Kartikeya Mishra', 'Utkarsh Dwivedi',
      'Prakhar Shukla', 'Vaibhav Tiwary', 'Mayur Chaturvedi', 'Ankit Bajpai', 'Saurav Awasthi', 'Devansh Pathak',
    ]),
  },
];

export const DEMO_MATCH = { id: 'demo', title: 'Krikbuzz Live — Demo League' };
