# Run every test file; one line each. Pass/fail is the exit code; the count is read from the output.
$env:NO_COLOR = '1'
$failed = 0
Get-ChildItem "$PSScriptRoot\test\*.test.js" | ForEach-Object {
  $out = @(node $_.FullName 2>&1 | ForEach-Object { "$_" })
  $code = $LASTEXITCODE
  $m = $out | Select-String -Pattern '^(\d+) passed$|^# pass (\d+)$' | Select-Object -Last 1
  $n = if ($m) { $m.Matches[0].Groups[1].Value + $m.Matches[0].Groups[2].Value } else { '?' }
  if ($code -ne 0) {
    $failed++
    "{0}: FAILED (exit {1})" -f $_.Name, $code
    $out | Select-Object -Last 15
  } else { "{0}: {1} passed" -f $_.Name, $n }
}
if ($failed) { "$failed file(s) FAILED" } else { 'all ok' }
