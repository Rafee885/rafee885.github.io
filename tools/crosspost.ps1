# Makes paste-ready Markdown copies of every post for dev.to, Hashnode and Medium, in crosspost/ (not committed).
# Each copy points back to the original with a canonical URL, so Google credits rafee885.github.io.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$site = 'https://rafee885.github.io'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$out = Join-Path $root 'crosspost'
New-Item -ItemType Directory -Force $out | Out-Null

function To-Markdown($html) {
  $s = $html -replace "`r`n", "`n"
  $s = [regex]::Replace($s, '<p class="lede">(.*?)</p>', '_$1_', 'Singleline')
  $s = [regex]::Replace($s, '<h2>(.*?)</h2>', "`n## `$1`n", 'Singleline')
  $s = [regex]::Replace($s, '<h3>(.*?)</h3>', "`n### `$1`n", 'Singleline')
  $s = [regex]::Replace($s, '<a href="([^"]+)">(.*?)</a>', '[$2]($1)', 'Singleline')
  $s = [regex]::Replace($s, '</?strong>', '**')
  $s = [regex]::Replace($s, '</?em>', '_')
  $s = [regex]::Replace($s, '</?code>', '`')
  # numbered lists
  $s = [regex]::Replace($s, '<ol>(.*?)</ol>', {
    param($m) $n = 0
    ([regex]::Matches($m.Groups[1].Value, '<li>(.*?)</li>', 'Singleline') | ForEach-Object { $n++; "$n. $($_.Groups[1].Value.Trim())" }) -join "`n"
  }, 'Singleline')
  $s = [regex]::Replace($s, '<li>(.*?)</li>', '- $1', 'Singleline')
  $s = [regex]::Replace($s, '</?(ul|p)>', '')
  $s = [System.Net.WebUtility]::HtmlDecode($s)
  $s = [regex]::Replace($s, '\n[ \t]+', "`n")
  $s = [regex]::Replace($s, '\n{3,}', "`n`n")
  $s.Trim()
}

$tagsFor = @{
  'Learning to code' = 'beginners, programming, python, javascript'
  'Projects' = 'webdev, javascript, opensource, beginners'
  'Careers' = 'career, beginners, programming, jobs'
}

foreach ($f in Get-ChildItem (Join-Path $root 'posts') -Filter *.html) {
  $raw = [IO.File]::ReadAllText($f.FullName, [Text.Encoding]::UTF8) -replace "`r`n", "`n"
  $i = $raw.IndexOf("`n---`n")
  $meta = @{}
  foreach ($line in $raw.Substring(0, $i) -split "`n") { if ($line -match '^(\w+):\s*(.*)$') { $meta[$matches[1]] = $matches[2].Trim() } }
  $url = "$site/blog/$($f.BaseName)/"
  $md = To-Markdown $raw.Substring($i + 5)
  $tags = if ($tagsFor[$meta.tag]) { $tagsFor[$meta.tag] } else { 'programming, beginners' }
  $footer = "`n`n---`n`n_Originally published on my blog at [rafee885.github.io]($url). I'm Rayhan Zaman Rafee, a software engineer from Bangladesh and the maker of [LearnCode Hub](https://rafee885.github.io/learncode-hub/)._"

  # dev.to: front matter sets title, tags and canonical URL automatically
  $devto = "---`ntitle: `"$($meta.title)`"`npublished: false`ndescription: `"$($meta.description)`"`ntags: $tags`ncanonical_url: $url`n---`n`n$md$footer`n"
  [IO.File]::WriteAllText((Join-Path $out "$($f.BaseName).devto.md"), $devto, $utf8)

  # Hashnode / Medium: plain Markdown, canonical URL is set in the editor
  $plain = "<!-- Title: $($meta.title) -->`n<!-- Subtitle: $($meta.description) -->`n<!-- Canonical / original URL: $url -->`n`n$md$footer`n"
  [IO.File]::WriteAllText((Join-Path $out "$($f.BaseName).md"), $plain, $utf8)
}
Write-Output "Wrote cross-post copies to $out"
