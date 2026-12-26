#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    bonsai_backend::run();
}
