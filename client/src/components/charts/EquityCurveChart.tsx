import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { EquityPoint } from '@shared/api.interface';

interface EquityCurveChartProps {
  data: EquityPoint[];
}

const EquityCurveChart = ({ data }: EquityCurveChartProps) => {
  const dates: string[] = data.map((p: EquityPoint) => p.date);
  const equities: number[] = data.map((p: EquityPoint) => p.equity);

  const option: EChartsOption = {
    tooltip: { trigger: 'axis' },
    legend: { type: 'scroll', bottom: 0, data: ['账户权益'] },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '20%',
      top: '8%',
      containLabel: true,
    },
    xAxis: { type: 'category', boundaryGap: false, data: dates },
    yAxis: { type: 'value', scale: true },
    series: [
      {
        name: '账户权益',
        type: 'line',
        data: equities,
        showSymbol: false,
        lineStyle: { width: 2, color: '#5239d0' },
        itemStyle: { color: '#5239d0' },
        areaStyle: { color: '#5239d0', opacity: 0.08 },
      },
    ],
  };

  return <ReactECharts option={option} theme="ud" className="h-[320px] w-full" />;
};

export default EquityCurveChart;
