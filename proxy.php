<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (!isset($_GET['url']) || empty($_GET['url'])) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => ['text' => 'Параметр url не передан']]);
    exit;
}

$url = $_GET['url'];

$allowed = [
    'https://api.rasp.yandex-net.ru/',
    'https://api.rasp.yandex.net/',
    'https://www.central-ppk.ru/'
];

$ok = false;
foreach ($allowed as $prefix) {
    if (strpos($url, $prefix) === 0) { $ok = true; break; }
}
if (!$ok) {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => ['text' => 'Домен не разрешён']]);
    exit;
}

$ch = curl_init($url);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 25);
curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 10);
curl_setopt($ch, CURLOPT_USERAGENT, 'MZD-Monitor/1.0');
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlError = curl_error($ch);
curl_close($ch);

header('Content-Type: application/json; charset=utf-8');

if ($response === false) {
    http_response_code(502);
    echo json_encode(['error' => ['text' => 'Ошибка запроса к API: ' . $curlError]]);
    exit;
}

http_response_code($httpCode ?: 200);
echo $response;
