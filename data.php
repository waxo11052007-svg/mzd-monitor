<?php
error_reporting(0);
ini_set('display_errors', '0');
session_start();
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

$DATA_DIR = __DIR__ . '/data';
if (!is_dir($DATA_DIR)) { @mkdir($DATA_DIR, 0755, true); }

$USERS_FILE = $DATA_DIR . '/users.json';
$ALERTS_FILE = $DATA_DIR . '/alerts.json';

function readJson($file, $default = []) {
    if (!file_exists($file)) return $default;
    $raw = @file_get_contents($file);
    $d = json_decode($raw, true);
    return is_array($d) ? $d : $default;
}
function writeJson($file, $data) {
    @file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}

$action = $_GET['action'] ?? '';

// РЕГИСТРАЦИЯ
if ($action === 'register') {
    $body = json_decode(file_get_contents('php://input'), true) ?: [];
    $login = trim($body['login'] ?? '');
    $password = trim($body['password'] ?? '');
    if (!$login || !$password) {
        echo json_encode(['error' => 'Логин и пароль обязательны']);
        exit;
    }
    $users = readJson($USERS_FILE, []);
    foreach ($users as $u) {
        if ($u['login'] === $login) {
            echo json_encode(['error' => 'Пользователь с таким логином уже существует']);
            exit;
        }
    }
    $users[] = [
        'login' => $login,
        'password' => password_hash($password, PASSWORD_DEFAULT),
        'role' => count($users) === 0 ? 'admin' : 'user', // первый зарегистрированный — админ
        'created' => date('c')
    ];
    writeJson($USERS_FILE, $users);
    echo json_encode(['ok' => true, 'role' => count($users) === 1 ? 'admin' : 'user']);
    exit;
}

// ВХОД
if ($action === 'login') {
    $body = json_decode(file_get_contents('php://input'), true) ?: [];
    $login = trim($body['login'] ?? '');
    $password = trim($body['password'] ?? '');
    $users = readJson($USERS_FILE, []);
    foreach ($users as $u) {
        if ($u['login'] === $login && password_verify($password, $u['password'])) {
            $_SESSION['user'] = ['login' => $u['login'], 'role' => $u['role'] ?? 'user'];
            echo json_encode(['ok' => true, 'login' => $u['login'], 'role' => $u['role'] ?? 'user']);
            exit;
        }
    }
    echo json_encode(['error' => 'Неверный логин или пароль']);
    exit;
}

// ВЫХОД
if ($action === 'logout') {
    session_destroy();
    echo json_encode(['ok' => true]);
    exit;
}

// КТО Я
if ($action === 'me') {
    echo json_encode(['user' => $_SESSION['user'] ?? null]);
    exit;
}

// Список ручных отмен — доступно всем
if ($action === 'alerts_list') {
    $alerts = readJson($ALERTS_FILE, []);
    echo json_encode(['alerts' => $alerts]);
    exit;
}

// Добавить/удалить отмены — только админ
if ($action === 'alerts_add' || $action === 'alerts_del') {
    $u = $_SESSION['user'] ?? null;
    if (!$u || ($u['role'] ?? '') !== 'admin') {
        http_response_code(403);
        echo json_encode(['error' => 'Доступ только для администратора']);
        exit;
    }
    $body = json_decode(file_get_contents('php://input'), true) ?: [];
    $alerts = readJson($ALERTS_FILE, []);
    if ($action === 'alerts_add') {
        $title = trim($body['title'] ?? '');
        $text = trim($body['text'] ?? '');
        if (!$title) { echo json_encode(['error' => 'Заголовок обязателен']); exit; }
        $alerts[] = [
            'id' => bin2hex(random_bytes(8)),
            'title' => $title,
            'text' => $text,
            'created' => date('c'),
            'author' => $u['login']
        ];
        writeJson($ALERTS_FILE, $alerts);
        echo json_encode(['ok' => true, 'alerts' => $alerts]);
        exit;
    }
    if ($action === 'alerts_del') {
        $id = $body['id'] ?? '';
        $alerts = array_values(array_filter($alerts, fn($a) => ($a['id'] ?? '') !== $id));
        writeJson($ALERTS_FILE, $alerts);
        echo json_encode(['ok' => true, 'alerts' => $alerts]);
        exit;
    }
}

echo json_encode(['error' => 'Неизвестное действие']);
