// Top airports: [IATA, ICAO, name, city, country (ISO 3166-1 alpha-2), lat, lon, IANA time zone]
// Built-in so the Seat Planner and the fare parser work with no network at all.
const RAW = [
  // India
  ['BLR', 'VOBL', 'Kempegowda International', 'Bengaluru', 'IN', 13.1986, 77.7066, 'Asia/Kolkata'],
  ['DEL', 'VIDP', 'Indira Gandhi International', 'Delhi', 'IN', 28.5562, 77.1, 'Asia/Kolkata'],
  ['BOM', 'VABB', 'Chhatrapati Shivaji Maharaj International', 'Mumbai', 'IN', 19.0896, 72.8656, 'Asia/Kolkata'],
  ['MAA', 'VOMM', 'Chennai International', 'Chennai', 'IN', 12.9941, 80.1709, 'Asia/Kolkata'],
  ['HYD', 'VOHS', 'Rajiv Gandhi International', 'Hyderabad', 'IN', 17.2403, 78.4294, 'Asia/Kolkata'],
  ['CCU', 'VECC', 'Netaji Subhas Chandra Bose International', 'Kolkata', 'IN', 22.6547, 88.4467, 'Asia/Kolkata'],
  ['COK', 'VOCI', 'Cochin International', 'Kochi', 'IN', 10.152, 76.4019, 'Asia/Kolkata'],
  ['GOI', 'VOGO', 'Dabolim', 'Goa', 'IN', 15.3808, 73.8314, 'Asia/Kolkata'],
  ['GOX', 'VOGA', 'Manohar International (Mopa)', 'Goa', 'IN', 15.7444, 73.8606, 'Asia/Kolkata'],
  ['AMD', 'VAAH', 'Sardar Vallabhbhai Patel International', 'Ahmedabad', 'IN', 23.0772, 72.6347, 'Asia/Kolkata'],
  ['PNQ', 'VAPO', 'Pune International', 'Pune', 'IN', 18.5821, 73.9197, 'Asia/Kolkata'],
  ['JAI', 'VIJP', 'Jaipur International', 'Jaipur', 'IN', 26.8242, 75.8122, 'Asia/Kolkata'],
  ['LKO', 'VILK', 'Chaudhary Charan Singh International', 'Lucknow', 'IN', 26.7606, 80.8893, 'Asia/Kolkata'],
  ['GAU', 'VEGT', 'Lokpriya Gopinath Bordoloi International', 'Guwahati', 'IN', 26.1061, 91.5859, 'Asia/Kolkata'],
  ['TRV', 'VOTV', 'Thiruvananthapuram International', 'Thiruvananthapuram', 'IN', 8.4821, 76.9201, 'Asia/Kolkata'],
  ['IXC', 'VICG', 'Chandigarh International', 'Chandigarh', 'IN', 30.6735, 76.7885, 'Asia/Kolkata'],
  ['PAT', 'VEPT', 'Jay Prakash Narayan', 'Patna', 'IN', 25.5913, 85.088, 'Asia/Kolkata'],
  ['BBI', 'VEBS', 'Biju Patnaik International', 'Bhubaneswar', 'IN', 20.2444, 85.8178, 'Asia/Kolkata'],
  ['IXB', 'VEBD', 'Bagdogra', 'Siliguri', 'IN', 26.6812, 88.3286, 'Asia/Kolkata'],
  ['SXR', 'VISR', 'Sheikh ul-Alam International', 'Srinagar', 'IN', 33.9871, 74.7742, 'Asia/Kolkata'],
  ['IXE', 'VOML', 'Mangaluru International', 'Mangaluru', 'IN', 12.9613, 74.8901, 'Asia/Kolkata'],
  ['CJB', 'VOCB', 'Coimbatore International', 'Coimbatore', 'IN', 11.03, 77.0434, 'Asia/Kolkata'],
  ['NAG', 'VANP', 'Dr. Babasaheb Ambedkar International', 'Nagpur', 'IN', 21.0922, 79.0472, 'Asia/Kolkata'],
  ['VNS', 'VEBN', 'Lal Bahadur Shastri International', 'Varanasi', 'IN', 25.4524, 82.8593, 'Asia/Kolkata'],
  ['IXZ', 'VOPB', 'Veer Savarkar International', 'Port Blair', 'IN', 11.6412, 92.7297, 'Asia/Kolkata'],
  ['ATQ', 'VIAR', 'Sri Guru Ram Dass Jee International', 'Amritsar', 'IN', 31.7096, 74.7973, 'Asia/Kolkata'],
  ['IDR', 'VAID', 'Devi Ahilya Bai Holkar', 'Indore', 'IN', 22.7218, 75.8011, 'Asia/Kolkata'],
  ['VTZ', 'VOVZ', 'Visakhapatnam', 'Visakhapatnam', 'IN', 17.7212, 83.2245, 'Asia/Kolkata'],
  ['IXM', 'VOMD', 'Madurai', 'Madurai', 'IN', 9.8345, 78.0934, 'Asia/Kolkata'],
  ['DED', 'VIDN', 'Jolly Grant', 'Dehradun', 'IN', 30.1897, 78.1803, 'Asia/Kolkata'],
  ['NMI', 'VANM', 'Navi Mumbai International', 'Navi Mumbai', 'IN', 18.99, 73.07, 'Asia/Kolkata'],
  // South Asia & Middle East
  ['CMB', 'VCBI', 'Bandaranaike International', 'Colombo', 'LK', 7.1808, 79.8841, 'Asia/Colombo'],
  ['MLE', 'VRMM', 'Velana International', 'Malé', 'MV', 4.1918, 73.529, 'Indian/Maldives'],
  ['KTM', 'VNKT', 'Tribhuvan International', 'Kathmandu', 'NP', 27.6966, 85.3591, 'Asia/Kathmandu'],
  ['DAC', 'VGHS', 'Hazrat Shahjalal International', 'Dhaka', 'BD', 23.8433, 90.3978, 'Asia/Dhaka'],
  ['DXB', 'OMDB', 'Dubai International', 'Dubai', 'AE', 25.2532, 55.3657, 'Asia/Dubai'],
  ['AUH', 'OMAA', 'Zayed International', 'Abu Dhabi', 'AE', 24.433, 54.6511, 'Asia/Dubai'],
  ['SHJ', 'OMSJ', 'Sharjah International', 'Sharjah', 'AE', 25.3286, 55.5172, 'Asia/Dubai'],
  ['DOH', 'OTHH', 'Hamad International', 'Doha', 'QA', 25.2731, 51.6081, 'Asia/Qatar'],
  ['MCT', 'OOMS', 'Muscat International', 'Muscat', 'OM', 23.5933, 58.2844, 'Asia/Muscat'],
  ['BAH', 'OBBI', 'Bahrain International', 'Manama', 'BH', 26.2708, 50.6336, 'Asia/Bahrain'],
  ['KWI', 'OKKK', 'Kuwait International', 'Kuwait City', 'KW', 29.2266, 47.9689, 'Asia/Kuwait'],
  ['RUH', 'OERK', 'King Khalid International', 'Riyadh', 'SA', 24.9576, 46.6988, 'Asia/Riyadh'],
  ['JED', 'OEJN', 'King Abdulaziz International', 'Jeddah', 'SA', 21.6796, 39.1565, 'Asia/Riyadh'],
  ['IST', 'LTFM', 'Istanbul Airport', 'Istanbul', 'TR', 41.2753, 28.7519, 'Europe/Istanbul'],
  ['TLV', 'LLBG', 'Ben Gurion', 'Tel Aviv', 'IL', 32.0114, 34.8867, 'Asia/Jerusalem'],
  ['CAI', 'HECA', 'Cairo International', 'Cairo', 'EG', 30.1219, 31.4056, 'Africa/Cairo'],
  // East & Southeast Asia, Oceania
  ['SIN', 'WSSS', 'Changi', 'Singapore', 'SG', 1.3644, 103.9915, 'Asia/Singapore'],
  ['KUL', 'WMKK', 'Kuala Lumpur International', 'Kuala Lumpur', 'MY', 2.7456, 101.7099, 'Asia/Kuala_Lumpur'],
  ['BKK', 'VTBS', 'Suvarnabhumi', 'Bangkok', 'TH', 13.69, 100.7501, 'Asia/Bangkok'],
  ['DMK', 'VTBD', 'Don Mueang International', 'Bangkok', 'TH', 13.9126, 100.6067, 'Asia/Bangkok'],
  ['HKT', 'VTSP', 'Phuket International', 'Phuket', 'TH', 8.1132, 98.3169, 'Asia/Bangkok'],
  ['CGK', 'WIII', 'Soekarno–Hatta International', 'Jakarta', 'ID', -6.1256, 106.6559, 'Asia/Jakarta'],
  ['DPS', 'WADD', 'Ngurah Rai International', 'Bali', 'ID', -8.7482, 115.1675, 'Asia/Makassar'],
  ['MNL', 'RPLL', 'Ninoy Aquino International', 'Manila', 'PH', 14.5086, 121.0198, 'Asia/Manila'],
  ['SGN', 'VVTS', 'Tan Son Nhat International', 'Ho Chi Minh City', 'VN', 10.8188, 106.6519, 'Asia/Ho_Chi_Minh'],
  ['HAN', 'VVNB', 'Noi Bai International', 'Hanoi', 'VN', 21.2212, 105.8072, 'Asia/Ho_Chi_Minh'],
  ['HKG', 'VHHH', 'Hong Kong International', 'Hong Kong', 'HK', 22.308, 113.9185, 'Asia/Hong_Kong'],
  ['TPE', 'RCTP', 'Taoyuan International', 'Taipei', 'TW', 25.0797, 121.2342, 'Asia/Taipei'],
  ['PVG', 'ZSPD', 'Pudong International', 'Shanghai', 'CN', 31.1443, 121.8083, 'Asia/Shanghai'],
  ['PEK', 'ZBAA', 'Capital International', 'Beijing', 'CN', 40.0799, 116.6031, 'Asia/Shanghai'],
  ['CAN', 'ZGGG', 'Baiyun International', 'Guangzhou', 'CN', 23.3924, 113.2988, 'Asia/Shanghai'],
  ['ICN', 'RKSI', 'Incheon International', 'Seoul', 'KR', 37.4602, 126.4407, 'Asia/Seoul'],
  ['NRT', 'RJAA', 'Narita International', 'Tokyo', 'JP', 35.772, 140.3929, 'Asia/Tokyo'],
  ['HND', 'RJTT', 'Haneda', 'Tokyo', 'JP', 35.5494, 139.7798, 'Asia/Tokyo'],
  ['KIX', 'RJBB', 'Kansai International', 'Osaka', 'JP', 34.4347, 135.244, 'Asia/Tokyo'],
  ['SYD', 'YSSY', 'Kingsford Smith', 'Sydney', 'AU', -33.9399, 151.1753, 'Australia/Sydney'],
  ['MEL', 'YMML', 'Melbourne Airport', 'Melbourne', 'AU', -37.669, 144.841, 'Australia/Melbourne'],
  ['PER', 'YPPH', 'Perth Airport', 'Perth', 'AU', -31.9403, 115.9669, 'Australia/Perth'],
  ['AKL', 'NZAA', 'Auckland Airport', 'Auckland', 'NZ', -37.0082, 174.785, 'Pacific/Auckland'],
  // Europe
  ['LHR', 'EGLL', 'Heathrow', 'London', 'GB', 51.47, -0.4543, 'Europe/London'],
  ['LGW', 'EGKK', 'Gatwick', 'London', 'GB', 51.1537, -0.1821, 'Europe/London'],
  ['MAN', 'EGCC', 'Manchester Airport', 'Manchester', 'GB', 53.3537, -2.275, 'Europe/London'],
  ['EDI', 'EGPH', 'Edinburgh Airport', 'Edinburgh', 'GB', 55.95, -3.3725, 'Europe/London'],
  ['DUB', 'EIDW', 'Dublin Airport', 'Dublin', 'IE', 53.4213, -6.2701, 'Europe/Dublin'],
  ['CDG', 'LFPG', 'Charles de Gaulle', 'Paris', 'FR', 49.0097, 2.5479, 'Europe/Paris'],
  ['AMS', 'EHAM', 'Schiphol', 'Amsterdam', 'NL', 52.3105, 4.7683, 'Europe/Amsterdam'],
  ['FRA', 'EDDF', 'Frankfurt Airport', 'Frankfurt', 'DE', 50.0379, 8.5622, 'Europe/Berlin'],
  ['MUC', 'EDDM', 'Munich Airport', 'Munich', 'DE', 48.3537, 11.775, 'Europe/Berlin'],
  ['ZRH', 'LSZH', 'Zurich Airport', 'Zurich', 'CH', 47.4582, 8.5555, 'Europe/Zurich'],
  ['VIE', 'LOWW', 'Vienna International', 'Vienna', 'AT', 48.1103, 16.5697, 'Europe/Vienna'],
  ['MAD', 'LEMD', 'Adolfo Suárez Madrid–Barajas', 'Madrid', 'ES', 40.4983, -3.5676, 'Europe/Madrid'],
  ['BCN', 'LEBL', 'Josep Tarradellas Barcelona–El Prat', 'Barcelona', 'ES', 41.2974, 2.0833, 'Europe/Madrid'],
  ['FCO', 'LIRF', 'Leonardo da Vinci–Fiumicino', 'Rome', 'IT', 41.8003, 12.2389, 'Europe/Rome'],
  ['MXP', 'LIMC', 'Malpensa', 'Milan', 'IT', 45.6306, 8.7281, 'Europe/Rome'],
  ['CPH', 'EKCH', 'Copenhagen Airport', 'Copenhagen', 'DK', 55.618, 12.656, 'Europe/Copenhagen'],
  ['HEL', 'EFHK', 'Helsinki Airport', 'Helsinki', 'FI', 60.3172, 24.9633, 'Europe/Helsinki'],
  ['ATH', 'LGAV', 'Athens International', 'Athens', 'GR', 37.9364, 23.9445, 'Europe/Athens'],
  // Americas
  ['JFK', 'KJFK', 'John F. Kennedy International', 'New York', 'US', 40.6413, -73.7781, 'America/New_York'],
  ['EWR', 'KEWR', 'Newark Liberty International', 'Newark', 'US', 40.6895, -74.1745, 'America/New_York'],
  ['ORD', 'KORD', "O'Hare International", 'Chicago', 'US', 41.9742, -87.9073, 'America/Chicago'],
  ['ATL', 'KATL', 'Hartsfield–Jackson Atlanta International', 'Atlanta', 'US', 33.6407, -84.4277, 'America/New_York'],
  ['DFW', 'KDFW', 'Dallas Fort Worth International', 'Dallas', 'US', 32.8998, -97.0403, 'America/Chicago'],
  ['IAD', 'KIAD', 'Washington Dulles International', 'Washington', 'US', 38.9531, -77.4565, 'America/New_York'],
  ['SFO', 'KSFO', 'San Francisco International', 'San Francisco', 'US', 37.6213, -122.379, 'America/Los_Angeles'],
  ['LAX', 'KLAX', 'Los Angeles International', 'Los Angeles', 'US', 33.9416, -118.4085, 'America/Los_Angeles'],
  ['SEA', 'KSEA', 'Seattle–Tacoma International', 'Seattle', 'US', 47.4502, -122.3088, 'America/Los_Angeles'],
  ['YYZ', 'CYYZ', 'Toronto Pearson International', 'Toronto', 'CA', 43.6777, -79.6248, 'America/Toronto'],
  ['YVR', 'CYVR', 'Vancouver International', 'Vancouver', 'CA', 49.1967, -123.1815, 'America/Vancouver'],
  ['GRU', 'SBGR', 'São Paulo/Guarulhos International', 'São Paulo', 'BR', -23.4356, -46.4731, 'America/Sao_Paulo'],
  ['MEX', 'MMMX', 'Mexico City International', 'Mexico City', 'MX', 19.4361, -99.0719, 'America/Mexico_City'],
  // Africa
  ['JNB', 'FAOR', 'O. R. Tambo International', 'Johannesburg', 'ZA', -26.1392, 28.246, 'Africa/Johannesburg'],
  ['NBO', 'HKJK', 'Jomo Kenyatta International', 'Nairobi', 'KE', -1.3192, 36.9278, 'Africa/Nairobi'],
  ['ADD', 'HAAB', 'Bole International', 'Addis Ababa', 'ET', 8.9779, 38.7993, 'Africa/Addis_Ababa'],
  ['MRU', 'FIMP', 'Sir Seewoosagur Ramgoolam International', 'Mauritius', 'MU', -20.43, 57.6833, 'Indian/Mauritius'],
];

export const AIRPORTS = RAW.map(([iata, icao, name, city, country, lat, lon, tz]) => ({ iata, icao, name, city, country, lat, lon, tz }));
export const BY_IATA = Object.fromEntries(AIRPORTS.map((a) => [a.iata, a]));
export const BY_ICAO = Object.fromEntries(AIRPORTS.map((a) => [a.icao, a]));

// City groups for natural-language search ("Tokyo" -> NRT/HND).
export const CITY_CODES = {
  tokyo: { code: 'TYO', sky: 'tyoa', airports: ['NRT', 'HND'], city: 'Tokyo' },
  london: { code: 'LON', sky: 'lond', airports: ['LHR', 'LGW'], city: 'London' },
  'new york': { code: 'NYC', sky: 'nyca', airports: ['JFK', 'EWR'], city: 'New York' },
  nyc: { code: 'NYC', sky: 'nyca', airports: ['JFK', 'EWR'], city: 'New York' },
  bangkok: { code: 'BKK', sky: 'bkkt', airports: ['BKK', 'DMK'], city: 'Bangkok' },
  dubai: { code: 'DXB', sky: 'dxba', airports: ['DXB'], city: 'Dubai' },
  goa: { code: 'GOI', sky: 'goia', airports: ['GOI', 'GOX'], city: 'Goa' },
  mumbai: { code: 'BOM', sky: 'bom', airports: ['BOM', 'NMI'], city: 'Mumbai' },
  bombay: { code: 'BOM', sky: 'bom', airports: ['BOM'], city: 'Mumbai' },
  bangalore: { code: 'BLR', sky: 'blr', airports: ['BLR'], city: 'Bengaluru' },
  bengaluru: { code: 'BLR', sky: 'blr', airports: ['BLR'], city: 'Bengaluru' },
  delhi: { code: 'DEL', sky: 'del', airports: ['DEL'], city: 'Delhi' },
  'new delhi': { code: 'DEL', sky: 'del', airports: ['DEL'], city: 'Delhi' },
  madras: { code: 'MAA', sky: 'maa', airports: ['MAA'], city: 'Chennai' },
  calcutta: { code: 'CCU', sky: 'ccu', airports: ['CCU'], city: 'Kolkata' },
  cochin: { code: 'COK', sky: 'cok', airports: ['COK'], city: 'Kochi' },
  trivandrum: { code: 'TRV', sky: 'trv', airports: ['TRV'], city: 'Thiruvananthapuram' },
  paris: { code: 'PAR', sky: 'pari', airports: ['CDG'], city: 'Paris' },
  osaka: { code: 'OSA', sky: 'osaa', airports: ['KIX'], city: 'Osaka' },
  shanghai: { code: 'SHA', sky: 'csha', airports: ['PVG'], city: 'Shanghai' },
  beijing: { code: 'BJS', sky: 'bjsa', airports: ['PEK'], city: 'Beijing' },
  seoul: { code: 'SEL', sky: 'sela', airports: ['ICN'], city: 'Seoul' },
  washington: { code: 'WAS', sky: 'wasa', airports: ['IAD'], city: 'Washington' },
  bali: { code: 'DPS', sky: 'dps', airports: ['DPS'], city: 'Bali' },
  maldives: { code: 'MLE', sky: 'mle', airports: ['MLE'], city: 'Malé' },
  singapore: { code: 'SIN', sky: 'sins', airports: ['SIN'], city: 'Singapore' },
  'kuala lumpur': { code: 'KUL', sky: 'kul', airports: ['KUL'], city: 'Kuala Lumpur' },
  'hong kong': { code: 'HKG', sky: 'hkg', airports: ['HKG'], city: 'Hong Kong' },
  'abu dhabi': { code: 'AUH', sky: 'auh', airports: ['AUH'], city: 'Abu Dhabi' },
};

// Countries for jurisdiction checks.
export const EU_EEA_CH = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'CH']);

export function findAirport(q) {
  if (!q) return null;
  const s = String(q).trim();
  const up = s.toUpperCase();
  if (BY_IATA[up]) return BY_IATA[up];
  if (BY_ICAO[up]) return BY_ICAO[up];
  const low = s.toLowerCase();
  const g = CITY_CODES[low];
  if (g) return BY_IATA[g.airports[0]];
  return AIRPORTS.find((a) => a.city.toLowerCase() === low) || AIRPORTS.find((a) => a.city.toLowerCase().startsWith(low) || a.name.toLowerCase().includes(low)) || null;
}

export function searchAirports(q, limit = 8) {
  const low = String(q || '').trim().toLowerCase();
  if (!low) return AIRPORTS.slice(0, limit);
  const scored = AIRPORTS.map((a) => {
    let s = 0;
    if (a.iata.toLowerCase() === low) s = 100;
    else if (a.iata.toLowerCase().startsWith(low)) s = 60;
    else if (a.city.toLowerCase().startsWith(low)) s = 50;
    else if (a.city.toLowerCase().includes(low)) s = 30;
    else if (a.name.toLowerCase().includes(low)) s = 20;
    return [s, a];
  }).filter(([s]) => s > 0);
  return scored.sort((x, y) => y[0] - x[0]).slice(0, limit).map(([, a]) => a);
}
