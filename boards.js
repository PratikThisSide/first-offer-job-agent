const sites = {
  Indeed: 'indeed.com',
  Naukri: 'naukri.com',
  LinkedIn: 'linkedin.com',
  Internshala: 'internshala.com',
  Wellfound: 'wellfound.com',
  Cutshort: 'cutshort.io',
  Hirist: 'hirist.tech',
  Instahyre: 'instahyre.com',
}
function search(site, title, location) {
  const term = encodeURIComponent(title),
    city = encodeURIComponent(location)
  const slug = (x) =>
    x
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  const t = slug(title),
    l = slug(location)
  return {
    Indeed:
      'https://in.indeed.com/jobs?q=' + term + '&l=' + city + '&sort=date',
    Naukri:
      'https://www.naukri.com/' +
      t +
      '-jobs' +
      (l ? '-in-' + l : '') +
      '?experience=0',
    LinkedIn:
      'https://www.linkedin.com/jobs/search/?keywords=' +
      term +
      '&location=' +
      city +
      '&f_E=1%2C2',
    Internshala:
      'https://internshala.com/internships/' +
      t +
      '-internship' +
      (l ? '-in-' + l : '') +
      '/',
    Wellfound: 'https://wellfound.com/jobs',
    Cutshort: 'https://cutshort.io/jobs/' + t + '-jobs-in-' + l,
    Hirist: 'https://www.hirist.tech/',
    Instahyre: 'https://www.instahyre.com/',
  }[site]
}
module.exports = { sites, search }
