// Brand the Electron runtime executable: embed our transparent cursor icon and
// SIDiver version metadata so Explorer, shortcuts and Properties all agree.
import { readFileSync, writeFileSync } from 'node:fs'
import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit'

export function patchWindowsExecutable(exePath, {
  iconPath,
  version,
  productName = 'SIDiver',
  fileDescription = 'SIDiver',
  companyName = 'SIDiver',
  copyright = 'Apache-2.0',
} = {}) {
  if (!iconPath || !version) throw new Error('iconPath and version are required')
  const exe = NtExecutable.from(readFileSync(exePath), { ignoreCert: true })
  const res = NtExecutableResource.from(exe)

  const iconFile = Data.IconFile.from(readFileSync(iconPath))
  const groups = Resource.IconGroupEntry.fromEntries(res.entries)
  if (!groups.length) throw new Error('No icon group resource found in ' + exePath)
  for (const group of groups) {
    Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      group.id,
      group.lang,
      iconFile.icons.map((item) => item.data),
    )
  }

  const versions = Resource.VersionInfo.fromEntries(res.entries)
  for (const vi of versions) {
    const language = vi.getAllLanguagesForStringValues()[0] ?? { lang: 1033, codepage: 1200 }
    vi.setFileVersion(version, language.lang)
    vi.setProductVersion(version, language.lang)
    vi.setStringValues(language, {
      ProductName: productName,
      FileDescription: fileDescription,
      CompanyName: companyName,
      LegalCopyright: copyright,
      InternalName: productName,
      OriginalFilename: `${productName}.exe`,
    })
    vi.outputToResourceEntries(res.entries)
  }

  res.outputResource(exe)
  writeFileSync(exePath, Buffer.from(exe.generate()))
  return { groups: groups.length, versions: versions.length }
}