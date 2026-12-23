use std::env;
use std::io::{self, Write};

fn parse_list(name: &str) -> Vec<i64> {
    env::var(name)
        .unwrap_or_default()
        .split(',')
        .filter(|part| !part.is_empty())
        .filter_map(|part| part.parse::<i64>().ok())
        .collect()
}

fn main() {
    let revenue = parse_list("PBMP_REVENUE");
    let target = parse_list("PBMP_TARGET");
    let shard = env::var("PBMP_SHARD").unwrap_or_else(|_| "1/1".to_string());
    let revenue_sum: i64 = revenue.iter().sum();
    let target_sum: i64 = target.iter().sum();
    let variance = revenue_sum - target_sum;
    let shortfall = if variance < 0 { -variance } else { 0 };
    let mut out = io::stdout();
    let _ = writeln!(out, "Shard: {shard}");
    let _ = writeln!(out, "Revenue: {revenue_sum}");
    let _ = writeln!(out, "Target: {target_sum}");
    let _ = writeln!(out, "Variance: {variance}");
    let _ = writeln!(out, "Shortfall: {shortfall}");
    let _ = writeln!(out, "RevenueValues: {}", revenue.iter().map(|value| value.to_string()).collect::<Vec<_>>().join(","));
    let _ = writeln!(out, "TargetValues: {}", target.iter().map(|value| value.to_string()).collect::<Vec<_>>().join(","));
}
