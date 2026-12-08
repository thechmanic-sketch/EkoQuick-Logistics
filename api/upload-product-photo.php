<?php
// Saves a store owner's product photo on EkoQuick's own hosting instead of
// Supabase storage. Only signed-in store owners (or admins) can upload; the
// caller's Supabase login is checked with Supabase itself on every request.
//
// POST multipart/form-data, field "photo", header "Authorization: Bearer <access token>"
// Response: {"url": "https://.../uploads/products/<user>/<random>.jpg"} or {"error": "..."}

header('Content-Type: application/json');
header('Cache-Control: no-store');

function fail($code, $message) {
    http_response_code($code);
    echo json_encode(['error' => $message]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'Use POST.');

// Supabase URL and public anon key come from the site's own config.js
$config = @file_get_contents(__DIR__ . '/../config.js');
if (!$config
    || !preg_match("/SUPABASE_URL\s*=\s*'([^']+)'/", $config, $u)
    || !preg_match("/SUPABASE_ANON_KEY\s*=\s*'([^']+)'/", $config, $k)) {
    fail(500, 'Server is missing its Supabase settings.');
}
$supabaseUrl = rtrim($u[1], '/');
$anonKey = $k[1];

// The browser's access token
$auth = isset($_SERVER['HTTP_AUTHORIZATION']) ? $_SERVER['HTTP_AUTHORIZATION']
      : (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION']) ? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] : '');
if (!$auth && function_exists('getallheaders')) {
    foreach (getallheaders() as $name => $value) {
        if (strtolower($name) === 'authorization') { $auth = $value; break; }
    }
}
if (!preg_match('/^Bearer\s+([A-Za-z0-9\-_\.]+)$/', trim($auth), $m)) fail(401, 'Please log in again.');
$token = $m[1];

function supabase_get($url, $anonKey, $token) {
    $headers = ['apikey: ' . $anonKey, 'Authorization: Bearer ' . $token, 'Accept: application/json'];
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_TIMEOUT => 15,
        ]);
        $body = curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => [
            'method' => 'GET', 'header' => implode("\r\n", $headers), 'timeout' => 15, 'ignore_errors' => true,
        ]]);
        $body = @file_get_contents($url, false, $ctx);
        $status = 0;
        if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $s)) $status = (int)$s[1];
    }
    return [$status, $body ? json_decode($body, true) : null];
}

// Who is this? (Supabase verifies the token for us)
list($status, $user) = supabase_get($supabaseUrl . '/auth/v1/user', $anonKey, $token);
if ($status !== 200 || empty($user['id'])) fail(401, 'Please log in again.');
$userId = $user['id'];
if (!preg_match('/^[0-9a-f\-]{36}$/', $userId)) fail(401, 'Please log in again.');

// Only store owners and admins may upload product photos
list($status, $rows) = supabase_get(
    $supabaseUrl . '/rest/v1/profiles?select=role&id=eq.' . $userId, $anonKey, $token);
$role = ($status === 200 && isset($rows[0]['role'])) ? $rows[0]['role'] : '';
if ($role !== 'supplier' && $role !== 'admin') fail(403, 'Only store owners can upload product photos.');

// The file itself
if (empty($_FILES['photo']) || $_FILES['photo']['error'] !== UPLOAD_ERR_OK) {
    $err = isset($_FILES['photo']['error']) ? $_FILES['photo']['error'] : -1;
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) fail(413, 'That photo is too big. Try a smaller one.');
    fail(400, 'No photo received.');
}
$file = $_FILES['photo'];
if ($file['size'] > 8 * 1024 * 1024) fail(413, 'That photo is too big (8 MB max).');

$info = @getimagesize($file['tmp_name']);
$types = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp'];
if (!$info || !isset($types[$info[2]])) fail(415, 'Please upload a JPG, PNG or WebP photo.');
$ext = $types[$info[2]];

// Save under uploads/products/<user id>/ with a random name
$dir = __DIR__ . '/../uploads/products/' . $userId;
if (!is_dir($dir) && !@mkdir($dir, 0755, true)) fail(500, 'Could not save the photo.');
$name = bin2hex(random_bytes(12)) . '.' . $ext;
if (!@move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) fail(500, 'Could not save the photo.');
@chmod($dir . '/' . $name, 0644);

$scheme = 'https';
$base = $scheme . '://' . $_SERVER['HTTP_HOST'] . rtrim(dirname(dirname($_SERVER['SCRIPT_NAME'])), '/\\');
echo json_encode(['url' => $base . '/uploads/products/' . $userId . '/' . $name]);
