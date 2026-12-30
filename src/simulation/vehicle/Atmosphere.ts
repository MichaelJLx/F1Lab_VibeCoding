// Track-local Y to approximate metres above sea level. Median of each
// circuits/*/sources/elevation/terrain.json minus median centreline Y,
// rounded to metres. Spa already uses absolute elevations.
const datum:Record<string,number>={
 'us-2012':159,'bh-2002':8,'az-2016':-20,'es-1991':121,
 'hu-1986':236,'sa-2021':5,'us-2023':633,'qa-2004':11,
 'es-2026':679,'au-1953':8,'mx-1962':2233,'us-2022':2,
 'mc-1929':16,'ca-1978':10,'it-1922':187,'br-1940':787,
 'cn-2004':2,'gb-1948':148,'sg-2008':19,'be-1925':0,
 'at-1969':681,'jp-1962':34,'ae-2009':-1,'nl-1948':6
};

// Dry standard troposphere, SI. No live weather is inferred from the track.
export function densityAt(altitude:number){
 return 1.225*Math.pow(1-2.25577e-5*Math.max(-500,Math.min(11000,altitude)),4.25588);
}
export function circuitDensity(id:string,y:number,air=15){
 // Keep the local standard pressure and apply the temperature departure
 // from the 15 °C reference session, including the altitude lapse rate.
 const altitude=(datum[id]??0)+y;
 const kelvin=288.15-.0065*altitude;
 return densityAt(altitude)*(kelvin/(kelvin+air-15));
}
