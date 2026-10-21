// Session-free UI shells only. Every data operation remains a protected API.
const contentKeys=['etusivu','palvelut','ura-ja-osaaminen','opetus-ja-koulutus','fysioterapia-ja-toimintakyky','liike-ja-hyvinvointi','uradynamo','yhteystiedot','asetukset'];
export const adminStaticRoutes=['/admin','/admin/tili','/admin/ajanvarausasetukset','/admin/aukioloajat','/admin/kalenteri','/admin/kuvat','/admin/palvelut','/admin/poikkeuspaivat','/admin/varaukset','/admin/videot','/admin/yhteydenotot',...contentKeys.flatMap(key=>[`/admin/sisalto/${key}`,`/admin/esikatselu/${key}`])];
export const adminArtifact=(path,ext)=>`/cdn-cgi/prerender/${path.slice(1).replaceAll('/','--')}.${ext}`;
export const staticAdminRoute=path=>adminStaticRoutes.includes(path)?path:/^\/admin\/varaukset\/[^/]+$/.test(path)?'/admin/varaukset':null;
