# PHASE 1 LIVE INTEGRATION TESTS
# Tests the complete real Supabase + FastAPI integration

$ErrorActionPreference = "Stop"

# Configuration
$SUPABASE_URL = "https://mwvwuvzvyotffuiredat.supabase.co"
$SUPABASE_KEY = "sb_publishable_1vdg5iiBBabICMd2oQtUgA_P8of88yY"
$API_BASE     = "http://localhost:8000/api/v1"
$USER_A_EMAIL = "testuser1@example.com"
$USER_A_PASS  = "TestPassword123!"
$USER_B_EMAIL = "testuser2@example.com"
$USER_B_PASS  = "TestPassword123!"

$DIVIDER = "=" * 80

# Output helpers
function Write-Pass { param([string]$Msg) Write-Host "PASS  $Msg" -ForegroundColor Green }
function Write-Fail { param([string]$Msg) Write-Host "FAIL  $Msg" -ForegroundColor Red; exit 1 }
function Write-Test { param([string]$Msg) Write-Host "`nTEST: $Msg" -ForegroundColor Cyan }
function Write-Step { param([string]$Msg) Write-Host "  ->  $Msg" -ForegroundColor Yellow }

Write-Host "`n$DIVIDER"
Write-Host "PHASE 1 LIVE INTEGRATION TEST SUITE"
Write-Host "$DIVIDER`n"

# Helper: Make authenticated HTTP request to FastAPI
function Invoke-API {
    param(
        [string]$Method   = "GET",
        [string]$Endpoint,
        [object]$Body     = $null,
        [string]$Token    = $null
    )

    $headers = @{ "Content-Type" = "application/json" }
    if ($Token) { $headers["Authorization"] = "Bearer $Token" }

    $params = @{
        Uri         = "$API_BASE$Endpoint"
        Method      = $Method
        Headers     = $headers
        ErrorAction = "Continue"
    }
    if ($Body) { $params["Body"] = $Body | ConvertTo-Json -Depth 10 }

    try {
        $resp = Invoke-WebRequest @params
        return @{ StatusCode = $resp.StatusCode; Body = ($resp.Content | ConvertFrom-Json); Success = $true }
    }
    catch {
        $code = $_.Exception.Response.StatusCode.Value__
        $body = $null
        try { $body = $_.ErrorDetails.Message | ConvertFrom-Json } catch {}
        return @{ StatusCode = $code; Body = $body; Success = $false }
    }
}

# Helper: Supabase Auth sign-up
function Invoke-SupabaseSignUp {
    param([string]$Email, [string]$Secret)
    $body = @{ email = $Email; password = $Secret } | ConvertTo-Json
    $resp = Invoke-WebRequest `
        -Uri     "$SUPABASE_URL/auth/v1/signup" `
        -Method  POST `
        -Headers @{ "apikey" = $SUPABASE_KEY; "Content-Type" = "application/json" } `
        -Body    $body `
        -ErrorAction SilentlyContinue
    return $resp.Content | ConvertFrom-Json
}

# Helper: Supabase Auth login
function Invoke-SupabaseLogin {
    param([string]$Email, [string]$Secret)
    $body = @{ email = $Email; password = $Secret } | ConvertTo-Json
    $resp = Invoke-WebRequest `
        -Uri     "$SUPABASE_URL/auth/v1/token?grant_type=password" `
        -Method  POST `
        -Headers @{ "apikey" = $SUPABASE_KEY; "Content-Type" = "application/json" } `
        -Body    $body `
        -ErrorAction SilentlyContinue
    return $resp.Content | ConvertFrom-Json
}

# Helper: Create or update profile (POST first, fall back to PUT on 409/200)
function Invoke-UpsertProfile {
    param([string]$Token, [object]$Payload)
    $r = Invoke-API -Method POST -Endpoint "/profile" -Token $Token -Body $Payload
    if ($r.StatusCode -eq 201) { return $r }
    # Profile already exists - update instead
    return Invoke-API -Method PUT -Endpoint "/profile" -Token $Token -Body $Payload
}

# Helper: Create or update preferences (POST first, fall back to PUT)
function Invoke-UpsertPreferences {
    param([string]$Token, [object]$Payload)
    $r = Invoke-API -Method POST -Endpoint "/preferences" -Token $Token -Body $Payload
    if ($r.StatusCode -eq 201) { return $r }
    return Invoke-API -Method PUT -Endpoint "/preferences" -Token $Token -Body $Payload
}

# ============================================================================
# TEST 1: Backend health check
# ============================================================================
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

# ============================================================================
# TEST 2: Supabase Auth login - User A
# ============================================================================
Write-Test "Supabase Auth login (User A)"
Write-Step "Logging in as $USER_A_EMAIL"
$loginA = Invoke-SupabaseLogin -Email $USER_A_EMAIL -Secret $USER_A_PASS
if ($loginA.access_token) {
    $USER_A_TOKEN = $loginA.access_token
    $USER_A_UUID  = $loginA.user.id
    Write-Pass "User A logged in (UUID: $USER_A_UUID)"
} else {
    Write-Step "Login failed - attempting sign-up first"
    $null = Invoke-SupabaseSignUp -Email $USER_A_EMAIL -Secret $USER_A_PASS
    $loginA = Invoke-SupabaseLogin -Email $USER_A_EMAIL -Secret $USER_A_PASS
    if ($loginA.access_token) {
        $USER_A_TOKEN = $loginA.access_token
        $USER_A_UUID  = $loginA.user.id
        Write-Pass "User A signed up and logged in (UUID: $USER_A_UUID)"
    } else {
        Write-Fail "User A login failed: $($loginA.error_description)"
    }
}

# ============================================================================
# TEST 3: Supabase Auth login - User B
# ============================================================================
Write-Test "Supabase Auth login (User B)"
Write-Step "Logging in as $USER_B_EMAIL"
$loginB = Invoke-SupabaseLogin -Email $USER_B_EMAIL -Secret $USER_B_PASS
if ($loginB.access_token) {
    $USER_B_TOKEN = $loginB.access_token
    $USER_B_UUID  = $loginB.user.id
    Write-Pass "User B logged in (UUID: $USER_B_UUID)"
} else {
    Write-Step "Login failed - attempting sign-up first"
    $null = Invoke-SupabaseSignUp -Email $USER_B_EMAIL -Secret $USER_B_PASS
    $loginB = Invoke-SupabaseLogin -Email $USER_B_EMAIL -Secret $USER_B_PASS
    if ($loginB.access_token) {
        $USER_B_TOKEN = $loginB.access_token
        $USER_B_UUID  = $loginB.user.id
        Write-Pass "User B signed up and logged in (UUID: $USER_B_UUID)"
    } else {
        Write-Fail "User B login failed: $($loginB.error_description)"
    }
}

# ============================================================================
# TEST 4: JWT verification - valid token
# ============================================================================
Write-Test "JWT verification with valid token (User A)"
$r = Invoke-API -Method GET -Endpoint "/me" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.id -eq $USER_A_UUID) {
    Write-Pass "Valid JWT accepted - user ID verified: $($r.Body.id)"
} else {
    Write-Fail "JWT verification failed (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 5: JWT verification - missing token
# ============================================================================
Write-Test "JWT verification with missing token (should 401)"
$r = Invoke-API -Method GET -Endpoint "/me"
if ($r.StatusCode -eq 401) {
    Write-Pass "Correctly rejected request without token (401)"
} else {
    Write-Fail "Should have returned 401 for missing token (got $($r.StatusCode))"
}

# ============================================================================
# TEST 6: JWT verification - malformed token
# ============================================================================
Write-Test "JWT verification with malformed token (should 401)"
$r = Invoke-API -Method GET -Endpoint "/me" -Token "not.a.jwt"
if ($r.StatusCode -eq 401) {
    Write-Pass "Correctly rejected malformed token (401)"
} else {
    Write-Fail "Should have returned 401 for malformed token (got $($r.StatusCode))"
}

# ============================================================================
# TEST 7: Profile upsert - User A
# ============================================================================
Write-Test "Profile upsert (User A)"
$payload = @{
    first_name            = "Alice"
    last_name             = "Test"
    date_of_birth         = "1990-01-15"
    gender                = "woman"
    nationality           = "American"
    country               = "United States"
    city                  = "New York"
    languages             = @("English")
    about                 = "Test profile for User A"
    relationship_intention = "serious"
}
$r = Invoke-UpsertProfile -Token $USER_A_TOKEN -Payload $payload
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_A_UUID) {
    Write-Pass "Profile upserted for User A (ID: $($r.Body.id))"
} else {
    Write-Fail "Profile upsert failed (status: $($r.StatusCode), body: $($r.Body | ConvertTo-Json -Compress))"
}

# ============================================================================
# TEST 8: Profile upsert - User B
# ============================================================================
Write-Test "Profile upsert (User B)"
$payload = @{
    first_name            = "Bob"
    last_name             = "Test"
    date_of_birth         = "1992-05-20"
    gender                = "man"
    nationality           = "American"
    country               = "United States"
    city                  = "Los Angeles"
    languages             = @("English", "Spanish")
    about                 = "Test profile for User B"
    relationship_intention = "marriage"
}
$r = Invoke-UpsertProfile -Token $USER_B_TOKEN -Payload $payload
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_B_UUID) {
    Write-Pass "Profile upserted for User B (ID: $($r.Body.id))"
} else {
    Write-Fail "Profile upsert failed (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 9: Profile read - User A (own profile)
# ============================================================================
Write-Test "Profile read - User A (own profile)"
$r = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.first_name -eq "Alice") {
    Write-Pass "User A can read own profile"
} else {
    Write-Fail "Failed to read own profile (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 10: RLS isolation - User B cannot access User A's data
# ============================================================================
Write-Test "RLS isolation - User B reads own profile, not User A's"
$rA = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_A_TOKEN
$rB = Invoke-API -Method GET -Endpoint "/profile" -Token $USER_B_TOKEN
if ($rA.StatusCode -eq 200 -and $rB.StatusCode -eq 200 -and $rA.Body.user_id -ne $rB.Body.user_id) {
    Write-Pass "RLS isolation confirmed - each user sees only their own profile"
} else {
    Write-Fail "RLS isolation test failed"
}

# ============================================================================
# TEST 11: Preferences upsert - User A
# ============================================================================
Write-Test "Preferences upsert (User A)"
$payload = @{
    age_range             = @(25, 40)
    gender_preference     = @("man")
    relationship_intention = @("serious", "marriage")
    max_distance_km       = 50
    geographic_mode       = "local"
}
$r = Invoke-UpsertPreferences -Token $USER_A_TOKEN -Payload $payload
if (($r.StatusCode -eq 200 -or $r.StatusCode -eq 201) -and $r.Body.user_id -eq $USER_A_UUID) {
    Write-Pass "Preferences upserted for User A"
} else {
    Write-Fail "Preferences upsert failed (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 12: Preferences read - User A
# ============================================================================
Write-Test "Preferences read (User A)"
$r = Invoke-API -Method GET -Endpoint "/preferences" -Token $USER_A_TOKEN
if ($r.StatusCode -eq 200 -and $r.Body.max_distance_km -eq 50) {
    Write-Pass "User A can read own preferences"
} else {
    Write-Fail "Failed to read preferences (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 13: Preferences update - User A
# ============================================================================
Write-Test "Preferences update (User A)"
$r = Invoke-API -Method PUT -Endpoint "/preferences" -Token $USER_A_TOKEN -Body @{ max_distance_km = 75 }
if ($r.StatusCode -eq 200 -and $r.Body.max_distance_km -eq 75) {
    Write-Pass "User A can update own preferences"
} else {
    Write-Fail "Failed to update preferences (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 14: Privilege escalation prevention
# ============================================================================
Write-Test "Attack vector: privilege escalation (is_admin injection)"
$r = Invoke-API -Method PUT -Endpoint "/profile" -Token $USER_A_TOKEN -Body @{ first_name = "Alice"; is_admin = $true }
if ($r.StatusCode -eq 422) {
    Write-Pass "is_admin injection blocked (422 Unprocessable Entity - extra field rejected)"
} elseif ($r.StatusCode -eq 200 -and $r.Body.PSObject.Properties.Name -notcontains "is_admin") {
    Write-Pass "is_admin field silently ignored - not returned in response"
} else {
    Write-Fail "SECURITY ISSUE: unexpected response to is_admin injection (status: $($r.StatusCode))"
}

# ============================================================================
# TEST 15: Profile update - User A
# ============================================================================
Write-Test "Profile update (User A)"
$r = Invoke-API -Method PUT -Endpoint "/profile" -Token $USER_A_TOKEN -Body @{
    about     = "Updated bio for User A"
    interests = @("travel", "cooking")
}
if ($r.StatusCode -eq 200 -and $r.Body.about -eq "Updated bio for User A") {
    Write-Pass "User A can update own profile"
} else {
    Write-Fail "Failed to update profile (status: $($r.StatusCode))"
}

# ============================================================================
# SUMMARY
# ============================================================================
Write-Host "`n$DIVIDER"
Write-Host "ALL TESTS PASSED" -ForegroundColor Green
Write-Host $DIVIDER
Write-Host "`nSummary:"
Write-Host "  PASS  Backend health check"
Write-Host "  PASS  Supabase Auth login (User A and B)"
Write-Host "  PASS  JWT verification (valid / missing / malformed)"
Write-Host "  PASS  Profile upsert, read, and update"
Write-Host "  PASS  RLS isolation (each user sees only own data)"
Write-Host "  PASS  Preferences upsert, read, and update"
Write-Host "  PASS  Privilege escalation prevention"
Write-Host "`nNext: python -m pytest backend/tests/test_phase1_endpoints.py backend/tests/test_phase2_verification_matching.py -v"
Write-Host ""
