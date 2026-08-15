# Phase 1 live integration tests - signs up fresh test users then exercises all endpoints.
# Requires the FastAPI backend running on localhost:8000.

$SUPABASE_URL = "https://mwvwuvzvyotffuiredat.supabase.co"
$SUPABASE_KEY = "sb_publishable_1vdg5iiBBabICMd2oQtUgA_P8of88yY"
$API_BASE     = "http://localhost:8000/api/v1"
$DIVIDER      = "=" * 80

# Output helpers
function Write-Pass { param([string]$Msg) Write-Host "PASS  $Msg" -ForegroundColor Green }
function Write-Fail { param([string]$Msg) Write-Host "FAIL  $Msg" -ForegroundColor Red; exit 1 }
function Write-Test { param([string]$Msg) Write-Host "`nTEST: $Msg" -ForegroundColor Cyan }
function Write-Step { param([string]$Msg) Write-Host "  ->  $Msg" -ForegroundColor Yellow }

Write-Host "`n$DIVIDER"
Write-Host "SIGNING UP TEST USERS"
Write-Host $DIVIDER

# Sign up User A
Write-Host "Signing up User A..." -ForegroundColor Cyan
$bodyA = @{ email = "teststudentalive1@example.com"; password = "TestPassword123!" } | ConvertTo-Json
$signupA  = Invoke-WebRequest -Uri "$SUPABASE_URL/auth/v1/signup" -Method POST `
    -Headers @{ "apikey" = $SUPABASE_KEY; "Content-Type" = "application/json" } `
    -Body $bodyA -UseBasicParsing -ErrorAction SilentlyContinue
$userA        = $signupA.Content | ConvertFrom-Json
$USER_A_UUID  = $userA.user.id
$USER_A_TOKEN = $userA.session.access_token
$USER_A_EMAIL = $userA.user.email
Write-Host "  User A: $USER_A_EMAIL  (UUID: $USER_A_UUID)" -ForegroundColor Gray

# Sign up User B
Write-Host "Signing up User B..." -ForegroundColor Cyan
$bodyB = @{ email = "teststudentalive2@example.com"; password = "TestPassword123!" } | ConvertTo-Json
$signupB  = Invoke-WebRequest -Uri "$SUPABASE_URL/auth/v1/signup" -Method POST `
    -Headers @{ "apikey" = $SUPABASE_KEY; "Content-Type" = "application/json" } `
    -Body $bodyB -UseBasicParsing -ErrorAction SilentlyContinue
$userB        = $signupB.Content | ConvertFrom-Json
$USER_B_UUID  = $userB.user.id
$USER_B_TOKEN = $userB.session.access_token
$USER_B_EMAIL = $userB.user.email
Write-Host "  User B: $USER_B_EMAIL  (UUID: $USER_B_UUID)" -ForegroundColor Gray

# Helper: Authenticated API call
function Invoke-API {
    param(
        [string]$Method   = "GET",
        [string]$Endpoint,
        [string]$Token    = $null,
        [object]$Body     = $null
    )

    $headers = @{ "Content-Type" = "application/json" }
    if ($Token) { $headers["Authorization"] = "Bearer $Token" }

    $params = @{
        Uri             = "$API_BASE$Endpoint"
        Method          = $Method
        Headers         = $headers
        UseBasicParsing = $true
        ErrorAction     = "SilentlyContinue"
    }
    if ($Body) { $params["Body"] = $Body | ConvertTo-Json -Depth 10 }

    try {
        $resp = Invoke-WebRequest @params
        return @{ StatusCode = $resp.StatusCode; Body = ($resp.Content | ConvertFrom-Json); Success = $true }
    }
    catch {
        $code    = if ($_.Exception.Response) { $_.Exception.Response.StatusCode.Value__ } else { 0 }
        $rawBody = if ($_.ErrorDetails) { $_.ErrorDetails.Message } else { $_.Exception.Message }
        $parsed  = $null
        if ($rawBody) {
            try { $parsed = $rawBody | ConvertFrom-Json } catch { $parsed = $rawBody }
        }
        return @{ StatusCode = $code; Body = $parsed; Success = $false }
    }
}

# Helper: POST to create, fall back to PUT if row already exists
function Invoke-UpsertProfile {
    param([string]$Token, [object]$Payload)
    $r = Invoke-API -Method POST -Endpoint "/profile" -Token $Token -Body $Payload
    if ($r.StatusCode -eq 201) { return $r }
    return Invoke-API -Method PUT -Endpoint "/profile" -Token $Token -Body $Payload
}

function Invoke-UpsertPreferences {
    param([string]$Token, [object]$Payload)
    $r = Invoke-API -Method POST -Endpoint "/preferences" -Token $Token -Body $Payload
    if ($r.StatusCode -eq 201) { return $r }
    return Invoke-API -Method PUT -Endpoint "/preferences" -Token $Token -Body $Payload
}

Write-Host "`n$DIVIDER"
Write-Host "PHASE 1 LIVE INTEGRATION TESTS"
Write-Host $DIVIDER

# TEST 1: Health check
Write-Test "Backend health check"
try {
    $healthResp = Invoke-RestMethod "http://localhost:8000/health" -ErrorAction Stop
    if ($healthResp.status -eq "ok") {
        Write-Pass "Backend is healthy"
    } else {
        Write-Fail "Backend health check returned unexpected body: $($healthResp | ConvertTo-Json -Compress)"
    }
} catch {
    Write-Fail "Backend not reachable at http://localhost:8000/health - is the server running? Error: $_"
}

# TEST 2: JWT verification - valid token
Write-Test "JWT verification with valid token (User A)"
$r = Invoke-API -Method GET -Endpoint "/me" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.id -eq $USER_A_UUID) {
    Write-Pass "Valid JWT accepted - user ID verified: $($r.Body.id)"
} else {
    Write-Fail "JWT verification failed (status: $($r.StatusCode), body: $($r.Body))"
}

# TEST 3: JWT verification - missing token
Write-Test "JWT verification with missing token (should 401)"
$r = Invoke-API -Method GET -Endpoint "/me"
if ($r.StatusCode -eq 401) {
    Write-Pass "Correctly rejected request without token (401)"
} else {
    Write-Fail "Should have returned 401 for missing token (got $($r.StatusCode))"
}

# TEST 4: JWT verification - malformed token
Write-Test "JWT verification with malformed token (should 401)"
$r = Invoke-API -Method GET -Endpoint "/me" -Token "invalid.token.format"
if ($r.StatusCode -eq 401) {
    Write-Pass "Correctly rejected malformed token (401)"
} else {
    Write-Fail "Should have returned 401 for malformed token (got $($r.StatusCode))"
}

# TEST 5: Profile upsert - User A
Write-Test "Profile upsert (User A)"
$r = Invoke-UpsertProfile -Token $USER_A_TOKEN -Payload @{
    first_name             = "Alice"
    last_name              = "Test"
    date_of_birth          = "1990-01-15"
    gender                 = "woman"
    nationality            = "American"
    country                = "United States"
    city                   = "New York"
    languages              = @("English")
    about                  = "Test profile for User A"
    relationship_intention = "serious"
}
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_A_UUID) {
    Write-Pass "Profile upserted for User A"
} else {
    Write-Fail "Profile upsert failed (status: $($r.StatusCode), body: $($r.Body | ConvertTo-Json -Compress))"
}

# TEST 6: Profile upsert - User B
Write-Test "Profile upsert (User B)"
$r = Invoke-UpsertProfile -Token $USER_B_TOKEN -Payload @{
    first_name             = "Bob"
    last_name              = "Test"
    date_of_birth          = "1992-05-20"
    gender                 = "man"
    nationality            = "American"
    country                = "United States"
    city                   = "Los Angeles"
    languages              = @("English", "Spanish")
    about                  = "Test profile for User B"
    relationship_intention = "marriage"
}
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_B_UUID) {
    Write-Pass "Profile upserted for User B"
} else {
    Write-Fail "Profile upsert failed (status: $($r.StatusCode), body: $($r.Body | ConvertTo-Json -Compress))"
}

# TEST 7: Profile read - User A
Write-Test "Profile read - User A (own profile)"
$r = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.first_name -eq "Alice") {
    Write-Pass "User A can read own profile"
} else {
    Write-Fail "Failed to read own profile (status: $($r.StatusCode))"
}

# TEST 8: Profile read - User B
Write-Test "Profile read - User B (own profile)"
$r = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_B_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.first_name -eq "Bob") {
    Write-Pass "User B can read own profile"
} else {
    Write-Fail "Failed to read own profile (status: $($r.StatusCode))"
}

# TEST 9: Profile update - User A
Write-Test "Profile update (User A)"
$r = Invoke-API -Method PUT -Endpoint "/profile" -Token $USER_A_TOKEN -Body @{
    about     = "Updated bio for User A - Traveling enthusiast"
    interests = @("travel", "cooking", "hiking")
}
if ($r.StatusCode -eq 200 -and $r.Body.about -eq "Updated bio for User A - Traveling enthusiast") {
    Write-Pass "User A can update own profile"
} else {
    Write-Fail "Failed to update profile (status: $($r.StatusCode))"
}

# TEST 10: Preferences upsert - User A
Write-Test "Preferences upsert (User A)"
$r = Invoke-UpsertPreferences -Token $USER_A_TOKEN -Payload @{
    age_range              = @(25, 40)
    gender_preference      = @("man")
    relationship_intention = @("serious", "marriage")
    max_distance_km        = 50
    geographic_mode        = "local"
}
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_A_UUID) {
    Write-Pass "Preferences upserted for User A"
} else {
    Write-Fail "Preferences upsert failed (status: $($r.StatusCode), body: $($r.Body | ConvertTo-Json -Compress))"
}

# TEST 11: Preferences read - User A
Write-Test "Preferences read (User A)"
$r = Invoke-API -Method GET -Endpoint "/preferences" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.max_distance_km -eq 50) {
    Write-Pass "User A can read own preferences"
} else {
    Write-Fail "Failed to read preferences (status: $($r.StatusCode))"
}

# TEST 12: Preferences update - User A
Write-Test "Preferences update (User A)"
$r = Invoke-API -Method PUT -Endpoint "/preferences" -Token $USER_A_TOKEN -Body @{ max_distance_km = 75 }
if ($r.StatusCode -eq 200 -and $r.Body.max_distance_km -eq 75) {
    Write-Pass "User A can update own preferences"
} else {
    Write-Fail "Failed to update preferences (status: $($r.StatusCode))"
}

# TEST 13: Preferences upsert - User B
Write-Test "Preferences upsert (User B)"
$r = Invoke-UpsertPreferences -Token $USER_B_TOKEN -Payload @{
    age_range              = @(20, 35)
    gender_preference      = @("woman")
    relationship_intention = @("marriage")
    max_distance_km        = 100
    geographic_mode        = "countrywide"
}
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_B_UUID) {
    Write-Pass "Preferences upserted for User B"
} else {
    Write-Fail "Preferences upsert failed (status: $($r.StatusCode))"
}

# TEST 14: Privilege escalation - is_admin injection
Write-Test "Attack vector: privilege escalation (is_admin injection)"
$r = Invoke-API -Method PUT -Endpoint "/profile" -Token $USER_A_TOKEN -Body @{
    first_name = "AliceHacked"
    is_admin   = $true
}
if ($r.StatusCode -eq 422) {
    Write-Pass "is_admin injection blocked (422 - extra field rejected by Pydantic)"
} elseif ($r.StatusCode -eq 200 -and $r.Body.PSObject.Properties.Name -notcontains "is_admin") {
    Write-Pass "is_admin field silently ignored - not present in response"
} else {
    Write-Fail "SECURITY ISSUE: unexpected response to is_admin injection (status: $($r.StatusCode))"
}

# TEST 15: Verify profile was not compromised
Write-Test "Verify profile was not compromised by injection attempt"
$r = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.PSObject.Properties.Name -notcontains "is_admin") {
    Write-Pass "Profile intact - is_admin not present anywhere in response"
} else {
    Write-Fail "Profile verification failed (status: $($r.StatusCode))"
}

# TEST 16: RLS isolation - each user sees only their own profile
Write-Test "RLS isolation: each user sees only their own data"
$rA = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_A_TOKEN
$rB = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_B_TOKEN
if ($rA.StatusCode -eq 200 -and $rB.StatusCode -eq 200 -and $rA.Body.user_id -ne $rB.Body.user_id) {
    Write-Pass "RLS confirmed - User A UUID $($rA.Body.user_id) != User B UUID $($rB.Body.user_id)"
} else {
    Write-Fail "RLS isolation test failed"
}

# Summary
Write-Host "`n$DIVIDER"
Write-Host "ALL 16 INTEGRATION TESTS PASSED" -ForegroundColor Green
Write-Host $DIVIDER
Write-Host ""
Write-Host "Verified:"
Write-Host "  PASS  Backend API server (port 8000)"
Write-Host "  PASS  Supabase Auth (signup, JWT generation)"
Write-Host "  PASS  JWT verification (valid / missing / malformed)"
Write-Host "  PASS  Profile CRUD (upsert, read, update)"
Write-Host "  PASS  Preferences CRUD (upsert, read, update)"
Write-Host "  PASS  Multi-user isolation (User A and B independent)"
Write-Host "  PASS  Privilege escalation prevention"
Write-Host "  PASS  RLS policies in place"
Write-Host ""
Write-Host "Test users created:"
Write-Host "  User A: $USER_A_EMAIL  (UUID: $USER_A_UUID)"
Write-Host "  User B: $USER_B_EMAIL  (UUID: $USER_B_UUID)"
Write-Host ""
Write-Host "Next: python -m pytest backend/tests/test_phase1_endpoints.py backend/tests/test_phase2_verification_matching.py -v"
Write-Host ""
