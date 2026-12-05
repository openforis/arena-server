// Downloads the DB-IP "IP to Country Lite" database (CC BY 4.0, https://db-ip.com), published monthly in MMDB format
// by the ip-location-db project, into geoip/ (not versioned: copied into dist/ by copy-assets and published with it).
// The file is downloaded again when older than maxAgeDays, or always with --force.
import fs from 'node:fs'
import path from 'node:path'

const url = 'https://github.com/sapics/ip-location-db/releases/download/latest/dbip-country.mmdb'
const filePath = path.resolve('geoip', 'dbip-country.mmdb')
const maxAgeDays = 30
const minSizeBytes = 1_000_000

const isUpToDate = () => {
  if (!fs.existsSync(filePath)) return false
  const ageDays = (Date.now() - fs.statSync(filePath).mtimeMs) / (24 * 60 * 60 * 1000)
  return ageDays < maxAgeDays
}

const download = async () => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = Buffer.from(await response.arrayBuffer())
  if (data.length < minSizeBytes) throw new Error(`unexpected file size: ${data.length} bytes`)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tempFilePath = `${filePath}.tmp`
  fs.writeFileSync(tempFilePath, data)
  fs.renameSync(tempFilePath, filePath)
  return data.length
}

if (!process.argv.includes('--force') && isUpToDate()) {
  console.log(`GeoIP database up to date: ${filePath}`)
} else {
  try {
    const size = await download()
    console.log(`GeoIP database downloaded: ${filePath} (${size} bytes)`)
  } catch (error) {
    console.error(`error downloading the GeoIP database from ${url}: ${error.message}`)
    process.exit(1)
  }
}
