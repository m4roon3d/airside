// IATA <-> ICAO airline codes, used to turn radar callsigns (IGO2134) into flight numbers (6E 2134).
const RAW = [
  ['6E', 'IGO', 'IndiGo', '#1E3A8A'], ['AI', 'AIC', 'Air India', '#DC2626'], ['IX', 'AXB', 'Air India Express', '#EA580C'],
  ['QP', 'AKJ', 'Akasa Air', '#F97316'], ['SG', 'SEJ', 'SpiceJet', '#E11D48'], ['UK', 'VTI', 'Vistara', '#7C3AED'],
  ['9I', 'LLR', 'Alliance Air', '#0EA5E9'], ['S5', 'SDG', 'Star Air', '#0284C7'], ['I5', 'IAD', 'AIX Connect', '#EA580C'],
  ['EK', 'UAE', 'Emirates', '#D71921'], ['EY', 'ETD', 'Etihad', '#B8860B'], ['QR', 'QTR', 'Qatar Airways', '#5C0632'],
  ['FZ', 'FDB', 'flydubai', '#1D4ED8'], ['G9', 'ABY', 'Air Arabia', '#B91C1C'], ['WY', 'OMA', 'Oman Air', '#0F766E'],
  ['SV', 'SVA', 'Saudia', '#047857'], ['GF', 'GFA', 'Gulf Air', '#A16207'], ['KU', 'KAC', 'Kuwait Airways', '#1E40AF'],
  ['SQ', 'SIA', 'Singapore Airlines', '#F59E0B'], ['TR', 'TGW', 'Scoot', '#FACC15'], ['MH', 'MAS', 'Malaysia Airlines', '#1E3A8A'],
  ['AK', 'AXM', 'AirAsia', '#DC2626'], ['TG', 'THA', 'Thai Airways', '#7C3AED'], ['CX', 'CPA', 'Cathay Pacific', '#0F766E'],
  ['JL', 'JAL', 'Japan Airlines', '#DC2626'], ['NH', 'ANA', 'ANA', '#1D4ED8'], ['KE', 'KAL', 'Korean Air', '#38BDF8'],
  ['CA', 'CCA', 'Air China', '#DC2626'], ['MU', 'CES', 'China Eastern', '#1E3A8A'], ['CZ', 'CSN', 'China Southern', '#0EA5E9'],
  ['UL', 'ALK', 'SriLankan Airlines', '#1D4ED8'], ['BG', 'BBC', 'Biman Bangladesh', '#047857'], ['RA', 'RNA', 'Nepal Airlines', '#DC2626'],
  ['BA', 'BAW', 'British Airways', '#1E3A8A'], ['VS', 'VIR', 'Virgin Atlantic', '#B91C1C'], ['LH', 'DLH', 'Lufthansa', '#F59E0B'],
  ['AF', 'AFR', 'Air France', '#1E40AF'], ['KL', 'KLM', 'KLM', '#0EA5E9'], ['LX', 'SWR', 'SWISS', '#DC2626'],
  ['TK', 'THY', 'Turkish Airlines', '#DC2626'], ['IB', 'IBE', 'Iberia', '#B91C1C'], ['AY', 'FIN', 'Finnair', '#1E40AF'],
  ['OS', 'AUA', 'Austrian', '#DC2626'], ['EI', 'EIN', 'Aer Lingus', '#047857'], ['FR', 'RYR', 'Ryanair', '#1E3A8A'],
  ['U2', 'EZY', 'easyJet', '#F97316'], ['AA', 'AAL', 'American Airlines', '#64748B'], ['UA', 'UAL', 'United', '#1E40AF'],
  ['DL', 'DAL', 'Delta', '#1E3A8A'], ['AC', 'ACA', 'Air Canada', '#DC2626'], ['QF', 'QFA', 'Qantas', '#DC2626'],
  ['ET', 'ETH', 'Ethiopian', '#047857'], ['KQ', 'KQA', 'Kenya Airways', '#B91C1C'], ['MK', 'MAU', 'Air Mauritius', '#DC2626'],
];
export const AIRLINES = RAW.map(([iata, icao, name, color]) => ({ iata, icao, name, color }));
const BY_ICAO = Object.fromEntries(AIRLINES.map((a) => [a.icao, a]));
const BY_IATA = Object.fromEntries(AIRLINES.map((a) => [a.iata, a]));
export const airlineByIata = (c) => BY_IATA[(c || '').toUpperCase()] || null;
export const airlineByIcao = (c) => BY_ICAO[(c || '').toUpperCase()] || null;

// "IGO2134" -> { iata: '6E', number: '2134', label: '6E 2134' }
export function callsignToFlight(cs) {
  const s = (cs || '').trim().toUpperCase();
  const m = s.match(/^([A-Z]{3})(\d{1,4}[A-Z]?)$/);
  if (!m) return null;
  const al = BY_ICAO[m[1]];
  if (!al) return null;
  return { iata: al.iata, number: m[2], label: `${al.iata} ${m[2]}`, airline: al };
}
// "6e2134", "AI 505", "BA118" -> { iata, number, label }
export function parseFlightNo(q) {
  const s = (q || '').toUpperCase().replace(/\s+/g, '');
  const m = s.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/) || s.match(/^([A-Z]{3})(\d{1,4}[A-Z]?)$/);
  if (!m) return null;
  let iata = m[1];
  if (iata.length === 3) { const a = BY_ICAO[iata]; if (!a) return null; iata = a.iata; }
  if (!/[A-Z]/.test(iata)) return null;
  return { iata, number: m[2].replace(/^0+(?=\d)/, ''), label: `${iata} ${m[2].replace(/^0+(?=\d)/, '')}`, airline: BY_IATA[iata] || null };
}
export const isIndianCarrier = (iata) => ['6E', 'AI', 'IX', 'QP', 'SG', 'UK', '9I', 'S5', 'I5'].includes((iata || '').toUpperCase());
export const isEuCarrier = (iata) => ['LH', 'AF', 'KL', 'IB', 'AY', 'OS', 'EI', 'FR', 'U2', 'LX'].includes((iata || '').toUpperCase());
export const isUkCarrier = (iata) => ['BA', 'VS', 'U2'].includes((iata || '').toUpperCase());
