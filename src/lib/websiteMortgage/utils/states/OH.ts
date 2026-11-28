import { GeoState } from './GeoState';

const countyRates: { [key: string]: number } = {
  Adams: 4.0, Allen: 4.0, Ashland: 4.0, Ashtabula: 4.0, Athens: 4.0,
  Auglaize: 4.0, Belmont: 4.0, Brown: 4.0, Butler: 3.0, Carroll: 4.0,
  Champaign: 4.0, Clark: 4.0, Clermont: 4.0, Clinton: 3.5, Columbiana: 4.0,
  Coshocton: 4.0, Crawford: 4.0, Cuyahoga: 4.0, Darke: 3.0, Defiance: 4.0,
  Delaware: 4.0, Erie: 4.0, Fairfield: 4.0, Fayette: 4.0, Franklin: 3.0,
  Fulton: 4.0, Gallia: 4.0, Geauga: 4.0, Greene: 2.0, Guernsey: 4.0,
  Hamilton: 3.0, Hancock: 3.0, Hardin: 4.0, Harrison: 4.0, Henry: 4.0,
  Highland: 3.0, Hocking: 4.0, Holmes: 4.0, Huron: 4.0, Jackson: 4.0,
  Jefferson: 4.0, Knox: 4.0, Lake: 4.0, Lawrence: 4.0, Licking: 4.0,
  Logan: 2.0, Lorain: 4.0, Lucas: 4.0, Madison: 3.0, Mahoning: 4.0,
  Marion: 4.0, Medina: 4.0, Meigs: 4.0, Mercer: 4.0, Miami: 2.0,
  Monroe: 4.0, Montgomery: 3.0, Morgan: 4.0, Morrow: 4.0, Muskingum: 4.0,
  Noble: 4.0, Ottawa: 4.0, Paulding: 4.0, Perry: 4.0, Pickaway: 4.0,
  Pike: 4.0, Portage: 4.0, Preble: 3.0, Putnam: 4.0, Richland: 4.0,
  Ross: 1.0, Sandusky: 4.0, Scioto: 4.0, Seneca: 4.0, Shelby: 4.0,
  Stark: 4.0, Summit: 4.0, Trumbull: 4.0, Tuscarawas: 4.0, Union: 4.0,
  'Van Wert': 4.0, Vinton: 4.0, Warren: 3.0, Washington: 4.0, Wayne: 4.0,
  Williams: 4.0, Wood: 3.0, Wyandot: 4.0,
};

function normalizeOhioCounty(county: string): string {
  const withoutState = county.split(',')[0]?.trim() || '';
  const withoutCountySuffix = withoutState.replace(/\s+County$/i, '').trim();
  return Object.keys(countyRates).find(
    (key) => key.toLowerCase() === withoutCountySuffix.toLowerCase()
  ) ?? withoutCountySuffix;
}

export class OH extends GeoState {
  private county: string;

  constructor(county = '') {
    super();
    this.county = normalizeOhioCounty(county);
  }

  public getLendersTitle(loanAmount: number): number {
    const tier1 = (4.0 * Math.min(loanAmount, 150000)) / 1000;
    const tier2 = (3.0 * Math.max(Math.min(loanAmount, 250000) - 150000, 0)) / 1000;
    const tier3 = (2.0 * Math.max(Math.min(loanAmount, 500000) - 250000, 0)) / 1000;
    const tier4 = (1.5 * Math.max(Math.min(loanAmount, 1000000) - 500000, 0)) / 1000;
    const tier5 = (1.25 * Math.max(loanAmount - 1000000, 0)) / 1000;

    const totalPremium = tier1 + tier2 + tier3 + tier4 + tier5 + 200;

    return parseFloat(Math.max(200, totalPremium).toFixed(2));
  }

  public getDeedTax(_loanAmount: number, includeSellerDeed = false, salesPrice = 0): number {
    // OH doesn't charge conveyance fee on refinances
    if (salesPrice <= 0) return 0;
    if (!includeSellerDeed) return 0;

    const countyRate = this.county ? (countyRates[this.county] || 4.0) : 4.0;
    const statewideParcelFee = 0.5; // $0.50 per $1,000 statewide
    const totalRatePerThousand = countyRate + statewideParcelFee;

    return parseFloat(((salesPrice / 1000) * totalRatePerThousand).toFixed(2));
  }
}
