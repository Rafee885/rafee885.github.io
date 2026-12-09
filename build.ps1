# Builds the site from posts/*.html.
# Each post file: header lines "key: value" (title, date yyyy-mm-dd, description, tag), a line "---", then the HTML body.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$site = 'https://rafee885.github.io'
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Read-Utf8($p) { [IO.File]::ReadAllText($p, [Text.Encoding]::UTF8) }
function Save-Text($p, $t) { $d = Split-Path $p; if (-not (Test-Path $d)) { New-Item -ItemType Directory -Force $d | Out-Null }; [IO.File]::WriteAllText($p, $t, $utf8) }
function Enc($s) { [System.Net.WebUtility]::HtmlEncode($s) }
$ci = [Globalization.CultureInfo]::InvariantCulture

# ---------- read posts ----------
$posts = foreach ($f in Get-ChildItem (Join-Path $root 'posts') -Filter *.html) {
  $raw = (Read-Utf8 $f.FullName) -replace "`r`n", "`n"
  $i = $raw.IndexOf("`n---`n")
  if ($i -lt 0) { throw "$($f.Name): missing --- line" }
  $meta = @{}
  foreach ($line in $raw.Substring(0, $i) -split "`n") { if ($line -match '^(\w+):\s*(.*)$') { $meta[$matches[1]] = $matches[2].Trim() } }
  foreach ($k in 'title', 'date', 'description') { if (-not $meta[$k]) { throw "$($f.Name): missing $k" } }
  $body = $raw.Substring($i + 5).Trim()
  $words = ([regex]::Replace($body, '<[^>]+>', ' ') -split '\s+' | Where-Object { $_ }).Count
  $date = [datetime]::ParseExact($meta.date, 'yyyy-MM-dd', $ci)
  [pscustomobject]@{
    slug = $f.BaseName; title = $meta.title; description = $meta.description; tag = $meta.tag
    date = $date; body = $body; minutes = [math]::Max(1, [math]::Ceiling($words / 220))
  }
}
$posts = @($posts | Sort-Object date -Descending)

# ---------- shared pieces ----------
$profile = @{
  name = 'Rayhan Zaman Rafee'
  github = 'https://github.com/Rafee885'
  linkedin = 'https://www.linkedin.com/in/rayhan-zaman-rafee-499898340/'
  facebook = 'https://www.facebook.com/rayhan.zaman.rafee/'
  youtube = 'https://www.youtube.com/@Engr.RayhanZamanRafee'
  photo = 'https://github.com/Rafee885.png?size=240'
}

function Head($title, $desc, $path, $type, $extra) {
  $url = $site + $path
  @"
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>$(Enc $title)</title>
  <meta name="description" content="$(Enc $desc)">
  <link rel="canonical" href="$url">
  <meta name="author" content="$($profile.name)">
  <meta name="theme-color" content="#0f766e">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="alternate" type="application/rss+xml" title="$($profile.name): Blog" href="/feed.xml">
  <meta property="og:type" content="$type">
  <meta property="og:site_name" content="$($profile.name)">
  <meta property="og:title" content="$(Enc $title)">
  <meta property="og:description" content="$(Enc $desc)">
  <meta property="og:url" content="$url">
  <meta property="og:image" content="$($profile.photo)">
  <meta name="twitter:card" content="summary">
$extra  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono&family=Newsreader:opsz,wght@6..72,500;6..72,600&display=swap">
  <link rel="stylesheet" href="/assets/style.css">
  <script src="/assets/site.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="top">
    <div class="wrap">
      <a class="brand" href="/">$($profile.name)</a>
      <nav aria-label="Main">
        <a href="/"$(if ($path -eq '/') { ' aria-current="page"' })>Home</a>
        <a href="/blog/"$(if ($path -like '/blog/*') { ' aria-current="page"' })>Blog</a>
        <a href="/#projects">Projects</a>
        <button type="button" class="theme" aria-label="Switch theme">☾</button>
      </nav>
    </div>
  </header>
"@
}

$foot = @"
  <footer class="foot">
    <div class="wrap">
      <span>© $((Get-Date).Year) $($profile.name) · Savar, Bangladesh</span>
      <span><a href="$($profile.github)" rel="me">GitHub</a> · <a href="$($profile.linkedin)" rel="me">LinkedIn</a> · <a href="$($profile.facebook)" rel="me">Facebook</a> · <a href="$($profile.youtube)" rel="me">YouTube</a> · <a href="/feed.xml">RSS</a></span>
    </div>
  </footer>
</body>
</html>
"@

function Fmt($d) { $d.ToString('d MMMM yyyy', $ci) }
function PostItem($p) {
  $tag = if ($p.tag) { "<span class=""tag"">$(Enc $p.tag)</span>" } else { '' }
@"
      <li>
        <span class="meta"><time datetime="$($p.date.ToString('yyyy-MM-dd'))">$(Fmt $p.date)</time> · $($p.minutes) min read$tag</span><br>
        <a class="title" href="/blog/$($p.slug)/">$(Enc $p.title)</a>
        <p>$(Enc $p.description)</p>
      </li>
"@
}

# ---------- post pages ----------
foreach ($p in $posts) {
  $path = "/blog/$($p.slug)/"
  $ld = @{
    '@context' = 'https://schema.org'; '@type' = 'BlogPosting'; headline = $p.title; description = $p.description
    datePublished = $p.date.ToString('yyyy-MM-dd'); url = $site + $path; mainEntityOfPage = $site + $path
    author = @{ '@type' = 'Person'; name = $profile.name; url = "$site/" }
  } | ConvertTo-Json -Compress -Depth 4
  $extra = "  <meta property=""article:published_time"" content=""$($p.date.ToString('yyyy-MM-dd'))"">`n  <script type=""application/ld+json"">$ld</script>`n"
  $tag = if ($p.tag) { " · $(Enc $p.tag)" } else { '' }
  $html = (Head "$($p.title) | $($profile.name)" $p.description $path 'article' $extra) + @"

  <main id="main" class="wrap article">
    <a class="back" href="/blog/">← All posts</a>
    <h1>$(Enc $p.title)</h1>
    <p class="meta"><time datetime="$($p.date.ToString('yyyy-MM-dd'))">$(Fmt $p.date)</time> · $($p.minutes) min read$tag</p>
    <article class="prose">
$($p.body)
    </article>
    <aside class="post-foot">
      <img src="$($profile.photo)" alt="" width="56" height="56" loading="lazy">
      <p><b>$($profile.name)</b> is a software engineer and programmer from Bangladesh and the maker of <a href="https://rafee885.github.io/learncode-hub/">LearnCode Hub</a>. <a href="/blog/">Read more posts</a>.</p>
    </aside>
  </main>

"@ + $foot
  Save-Text (Join-Path $root "blog\$($p.slug)\index.html") $html
}

# ---------- blog index ----------
$list = ($posts | ForEach-Object { PostItem $_ }) -join "`n"
$blog = (Head "Blog | $($profile.name)" "Writing by $($profile.name) on learning to code, software projects, and tech careers in Bangladesh." '/blog/' 'website' '') + @"

  <main id="main" class="wrap">
    <section>
      <h1>Blog</h1>
      <p class="tagline">Notes on learning to code, things I build, and working in tech in Bangladesh. <a href="/feed.xml">Subscribe via RSS</a>.</p>
      <ul class="posts">
$list
      </ul>
    </section>
  </main>

"@ + $foot
Save-Text (Join-Path $root 'blog\index.html') $blog

# ---------- home ----------
$latest = ($posts | Select-Object -First 3 | ForEach-Object { PostItem $_ }) -join "`n"
$personLd = @{
  '@context' = 'https://schema.org'; '@type' = 'Person'; name = $profile.name; url = "$site/"; image = $profile.photo
  alternateName = @('Rafee', 'Rayhan Rafee', 'Rafee885'); knowsAbout = @('Software engineering', 'Web development', 'JavaScript', 'Python', 'C')
  jobTitle = 'Software Engineer'; address = @{ '@type' = 'PostalAddress'; addressLocality = 'Savar'; addressCountry = 'BD' }
  sameAs = @($profile.github, $profile.linkedin, $profile.facebook, $profile.youtube)
} | ConvertTo-Json -Compress -Depth 4
$homePage = (Head "$($profile.name): Software Engineer and Programmer" "$($profile.name) is a software engineer and programmer from Bangladesh. Blog posts on learning to code, projects, and tech careers." '/' 'website' "  <script type=""application/ld+json"">$personLd</script>`n") + @"

  <main id="main" class="wrap">
    <section class="hero">
      <div class="hero-row">
        <img src="$($profile.photo)" alt="$($profile.name)" width="96" height="96">
        <div>
          <h1>$($profile.name)</h1>
          <p class="tagline">Software Engineer · Programmer · IEEE Member · Bangladesh</p>
        </div>
      </div>
      <p class="intro">I build software and free tools that help people learn to code. On this blog I write about learning programming, the projects I'm working on, and building a tech career in Bangladesh.</p>
      <ul class="chips">
        <li><a href="$($profile.github)" rel="me">GitHub</a></li>
        <li><a href="$($profile.linkedin)" rel="me">LinkedIn</a></li>
        <li><a href="$($profile.facebook)" rel="me">Facebook</a></li>
        <li><a href="$($profile.youtube)" rel="me">YouTube</a></li>
      </ul>
    </section>

    <section aria-labelledby="latest">
      <div class="section-title"><h2 id="latest">Latest posts</h2><a href="/blog/">All posts →</a></div>
      <ul class="posts">
$latest
      </ul>
    </section>

    <section id="projects" aria-labelledby="projects-h">
      <div class="section-title"><h2 id="projects-h">Projects</h2><a href="$($profile.github)">More on GitHub →</a></div>
      <div class="projects">
        <a class="project" href="https://rafee885.github.io/learncode-hub/"><b>LearnCode Hub</b><span>Free coding basics, 30 browser challenges, a language quiz and the best free courses.</span></a>
        <a class="project" href="https://rafee885.github.io/bd-job-guide-ai/"><b>BD Job Guide AI</b><span>An AI career guide for job seekers in Bangladesh (in progress).</span></a>
        <a class="project" href="https://github.com/Rafee885/c-password-strength-checker"><b>Password strength checker</b><span>Entropy-based password strength estimator in C.</span></a>
        <a class="project" href="https://github.com/Rafee885/task-manager-js"><b>Task manager</b><span>Task manager in vanilla JavaScript with localStorage.</span></a>
      </div>
    </section>
  </main>

"@ + $foot
Save-Text (Join-Path $root 'index.html') $homePage

# ---------- 404 ----------
$nf = (Head "Page not found | $($profile.name)" 'This page does not exist.' '/404.html' 'website' "  <meta name=""robots"" content=""noindex"">`n") + @"

  <main id="main" class="wrap">
    <section class="hero">
      <h1>Page not found</h1>
      <p class="intro">That link doesn't go anywhere. Try the <a href="/">home page</a> or the <a href="/blog/">blog</a>.</p>
    </section>
  </main>

"@ + $foot
Save-Text (Join-Path $root '404.html') $nf

# ---------- feed, sitemap, robots ----------
$items = ($posts | ForEach-Object {
  $u = "$site/blog/$($_.slug)/"
  "  <item>`n    <title>$(Enc $_.title)</title>`n    <link>$u</link>`n    <guid>$u</guid>`n    <pubDate>$($_.date.ToString('ddd, dd MMM yyyy 00:00:00 +0600', $ci))</pubDate>`n    <description>$(Enc $_.description)</description>`n  </item>"
}) -join "`n"
Save-Text (Join-Path $root 'feed.xml') "<?xml version=""1.0"" encoding=""UTF-8""?>`n<rss version=""2.0"">`n<channel>`n  <title>$($profile.name): Blog</title>`n  <link>$site/blog/</link>`n  <description>Learning to code, projects, and tech careers in Bangladesh.</description>`n  <language>en</language>`n$items`n</channel>`n</rss>`n"

$urls = @("$site/", "$site/blog/") + ($posts | ForEach-Object { "$site/blog/$($_.slug)/" })
Save-Text (Join-Path $root 'sitemap.xml') ("<?xml version=""1.0"" encoding=""UTF-8""?>`n<urlset xmlns=""http://www.sitemaps.org/schemas/sitemap/0.9"">`n" + (($urls | ForEach-Object { "  <url><loc>$_</loc></url>" }) -join "`n") + "`n</urlset>`n")
Save-Text (Join-Path $root 'robots.txt') "User-agent: *`nAllow: /`nSitemap: $site/sitemap.xml`nSitemap: $site/learncode-hub/sitemap.xml`nSitemap: $site/bd-job-guide-ai/sitemap.xml`n"

Write-Output "Built $($posts.Count) posts, home, blog index, 404, feed.xml, sitemap.xml"
